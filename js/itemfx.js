// =====================================================================
// MAGIC ITEMS WITH RULES (gap analysis nice-to-have: "Magic items that only show text", DMG 2024 chapter 7)
// Items of the content packs (modules/srd/items.js, the private DMG pack) that only showed their text get their
// rules here, by item name, at load: whatever pack an item comes from, and nothing happens when a pack is absent.
// The item's text then ends with what the app applies. An item counts while it is carried, not marked unequipped
// or not worn, and attuned when it needs Attunement (as for every other item, engine/features.js).
//
// Always on (profile effects, engine/features.js):
//   Mantle of Spell Resistance, Spellguard Shield, Staff of the Magi   Advantage on saves against spells
//   Robe of the Archmagi                    + Advantage on saves against spells, +2 spell attacks
//   Gloves of Thievery                      +5 Dexterity (Sleight of Hand)        (fx skillBonus, js/features-ui.js)
//   Wraps of Unarmed Power +1/+2/+3, Demon Armor   +N / +1 to hit and damage with Unarmed Strikes (target 'unarmed')
//   Wand of the War Mage +N, Rod of the Pact Keeper +N   +N to spell attack rolls (fx spellAtk, spellAtkBonus() in js/magic.js)
//   Talisman of Pure Good / of Ultimate Evil, Staff of Power, Staff of the Magi, Staff of the Woodlands   +2 spell attacks
//   Staff of Power / of the Magi / of the Woodlands / of Thunder and Lightning +2, Staff of Striking +3: a magic
//   Quarterstaff; Rod of Lordly Might: a +3 Mace. The Weapons list gets the row once (the Inventory redraw adds it).
//   Staff of Fire / of Frost: a plain Quarterstaff row (DMG: a staff can be used as a nonmagical Quarterstaff), so it
//   can sit in a weapon set. Their Resistance, Staff of Power's +2 AC, saves and spell attacks, and Staff of the Magi's
//   and of the Woodlands' spell attack bonus (and the Magi's Advantage on saves against spells) work only while the
//   staff is in the weapon set in hand (held: true in the pack, engine/features.js itemsOf).
// Speeds on the battle map (Terrain's speeds, js/terrain.js): Ring of Swimming (Swim 40), Cloak of the Manta Ray
//   (Swim 60), Mariner's Armor (Swim = Speed), Gloves of Swimming and Climbing (Swim and Climb = Speed), Slippers of
//   Spider Climbing and Cloak of Arachnida (Climb = Speed), Ring of Water Walking (deep water costs no extra
//   movement). Broom of Flying (Fly 50 while you ride it: 🧹 Ride) and Wings of Flying (Fly 60: Magic action, 1 hour,
//   then not for 1d12 hours) are switched on and off.
// When a monster attacks you (enemyAttack, js/combat.js):
//   Cloak of Displacement                   Disadvantage on the attack, until you take damage (back at the start
//                                           of your turn); not while Incapacitated, Restrained or Grappled
//   Arrow-Catching Shield                   +2 AC against ranged attacks (shield in hand)
//   Shield of Missile Attraction            Resistance to the damage of ranged attacks (shield in hand)
//   Adamantine Armor (or a worn suit with "Adamantine" in its name; medium or heavy)   a Critical Hit becomes a hit
// Uses (🪄 buttons among the character's actions, and the Inventory's Use button):
//   Spells from items: Necklace of Fireballs (Fireball DC 15; 1d6+3 beads, more beads at once cast it 1 level higher
//   each), Circlet of Blasting (Scorching Ray +5, once per dawn), Wind Fan (Gust of Wind DC 13; once per dawn is safe,
//   each further use that day has a cumulative 20% chance to tear it), Helm of Telepathy (Detect Thoughts DC 13 at
//   will, Suggestion DC 13 once per dawn), Boots of Levitation (Levitate), Ring of Jumping (Jump), Hat of Disguise
//   (Disguise Self), Helm of Comprehending Languages (Comprehend Languages), Ring of Telekinesis (Telekinesis), all at
//   will; Cape of the Mountebank (Dimension Door), Driftglobe (Light at will, Daylight), Sending Stones (Sending),
//   Plate Armor of Etherealness (Etherealness), Sylvan Talon (Message), once per dawn. Like a Charm or a scroll: no
//   spell slot, no components, the spell's own casting time. The item's DC and attack bonus when it has them, else
//   the character's own (8 + Proficiency Bonus + the best of INT, WIS, CHA without a spellcasting ability).
//   Ring of Invisibility (Magic action: Invisible until you attack or cast a spell, or end it), Cloak of
//   Invisibility (Magic action: Invisible until you pull the hood down), Boots of Speed (Bonus Action: Speed doubled,
//   up to 10 minutes a Long Rest in all), Clockwork Amulet (once per dawn: your next attack roll's d20 is a 10).
//   Manuals and Tomes (Bodily Health, Gainful Exercise, Quickness of Action, Clear Thought, Leadership and Influence,
//   Understanding): 48 hours of study, not in a fight: the score +2 (up to 30); the book then loses its magic.
// Rests: Ioun Stone of Regeneration (15 HP) and Ring of Regeneration (6d6 HP: 1d6 every 10 minutes) heal in a Short
//   Rest (an hour) when you have at least 1 Hit Point. A Long Rest, or a day passing (Gifts / Travel), is a dawn.
// Not done (text stays a reminder): summoning items (Figurines, Horn of Valhalla, elemental bowls...; see summons),
//   Animated Shield, Spellguard's Disadvantage on spell attacks (monster attacks don't say which are spells), Boots of
//   Speed's Disadvantage on Opportunity Attacks, Ring of Spell Turning, Necklace of Prayer Beads. Curses: js/curseditems.js.
// State: S.fx.items = { dawn: { 'Item#n': uses }, on: { name: true }, clock, speedLeft, wingsCool }, inventory entry
//   .beads (Necklace of Fireballs) and .ifxRow (weapon row added once).
//   ItemFX.RULES, ItemFX.CASTS, ItemFX.active(name, data), ItemFX.speeds(key, sp), ItemFX.defense(foe, attack, ranged),
//   ItemFX.cast(name, i, beads), ItemFX.castFree(spell, { from, dc, atk, done }) (a spell with no slot, for js/bastion.js), ItemFX.toggle(name), ItemFX.study(entryId), ItemFX.open(name), ItemFX.extras()
// =====================================================================
(function () {
  const E = window.SRDEngine; if (!E || typeof P === 'undefined') return;
  const IX = window.ItemFX = {};
  const norm = n => String(n || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9+']+/g, ' ').trim();
  const who = () => ($('charName') && $('charName').value) || 'You';
  const SPELLRES = { type: 'adv', target: 'save_vs_spell' };
  const atk = n => ({ type: 'spellAtk', value: n });
  const unarmed = n => [{ type: 'toHit', target: 'unarmed', value: n }, { type: 'dmgBonus', target: 'unarmed', value: n }];
  const staff = n => ({ base: 'Quarterstaff', bonus: n });
  const BOOKS = { 'Manual of Bodily Health': 'con', 'Manual of Gainful Exercise': 'str', 'Manual of Quickness of Action': 'dex', 'Tome of Clear Thought': 'int', 'Tome of Leadership and Influence': 'cha', 'Tome of Understanding': 'wis' };

  // name -> { fx, weapon, move: { swim|climb|fly: feet or 'walk' }, toggle, note }
  const R = IX.RULES = {
    'Mantle of Spell Resistance': { fx: [SPELLRES], note: 'Advantage on saves against spells' },
    'Spellguard Shield': { fx: [SPELLRES], note: 'Advantage on saves against spells' },
    'Robe of the Archmagi': { fx: [SPELLRES, atk(2)], note: 'Advantage on saves against spells, +2 spell attacks' },
    'Staff of the Magi': { fx: [SPELLRES, atk(2)], weapon: staff(2), note: 'Advantage on saves against spells, +2 spell attacks, +2 Quarterstaff; its bonuses need it in hand' },
    'Staff of Power': { fx: [atk(2)], weapon: staff(2), note: '+2 spell attacks, +2 Quarterstaff; its bonuses need it in hand' },
    'Staff of the Woodlands': { fx: [atk(2)], weapon: staff(2), note: '+2 spell attacks, +2 Quarterstaff; its bonus needs it in hand' },
    'Staff of Thunder and Lightning': { weapon: staff(2), note: '+2 Quarterstaff' },
    'Staff of Fire': { weapon: { base: 'Quarterstaff' }, note: 'a Quarterstaff for the weapon sets; its Resistance needs it in hand' },
    'Staff of Frost': { weapon: { base: 'Quarterstaff' }, note: 'a Quarterstaff for the weapon sets; its Resistance needs it in hand' },
    'Staff of Striking': { weapon: staff(3), note: '+3 Quarterstaff' },
    'Rod of Lordly Might': { weapon: { base: 'Mace', bonus: 3 }, note: '+3 Mace' },
    'Talisman of Pure Good': { fx: [atk(2)], note: '+2 spell attacks' },
    'Talisman of Ultimate Evil': { fx: [atk(2)], note: '+2 spell attacks' },
    'Gloves of Thievery': { fx: [{ type: 'skillBonus', target: 'sleight', value: 5 }], note: '+5 Sleight of Hand' },
    'Demon Armor': { fx: unarmed(1), note: '+1 to hit and damage with Unarmed Strikes' },
    'Ring of Swimming': { move: { swim: 40 }, note: 'Swim Speed 40 ft on the map' },
    'Cloak of the Manta Ray': { move: { swim: 60 }, note: 'Swim Speed 60 ft on the map' },
    "Mariner's Armor": { move: { swim: 'walk' }, note: 'Swim Speed equal to your Speed on the map' },
    'Gloves of Swimming and Climbing': { move: { swim: 'walk', climb: 'walk' }, note: 'Swim and Climb Speeds equal to your Speed on the map' },
    'Slippers of Spider Climbing': { move: { climb: 'walk' }, note: 'Climb Speed equal to your Speed on the map' },
    'Cloak of Arachnida': { move: { climb: 'walk' }, note: 'Climb Speed equal to your Speed on the map' },
    'Ring of Water Walking': { move: { swim: 'walk' }, notSwim: true, note: 'deep water costs no extra movement on the map' },
    'Broom of Flying': { move: { fly: 50 }, toggle: 'free', note: 'Fly Speed 50 ft on the map while you ride it (🧹 Ride)' },
    'Wings of Flying': { move: { fly: 60 }, toggle: 'action', note: 'Fly Speed 60 ft on the map for 1 hour (Magic action), then not for 1d12 hours' },
    'Cloak of Displacement': { note: 'Disadvantage on attack rolls against you until you take damage' },
    'Arrow-Catching Shield': { note: '+2 AC against ranged attacks' },
    'Shield of Missile Attraction': { note: 'Resistance to the damage of ranged attacks' },
    'Adamantine Armor': { note: 'a Critical Hit against you becomes a normal hit' },
    'Ring of Invisibility': { toggle: 'action', note: 'Magic action: Invisible until you attack or cast a spell' },
    'Cloak of Invisibility': { toggle: 'action', note: 'Magic action: Invisible until you pull the hood down' },
    'Boots of Speed': { toggle: 'bonus', note: 'Bonus Action: Speed doubled, up to 10 minutes per Long Rest' },
    'Clockwork Amulet': { note: 'once per dawn your next attack roll\'s d20 counts as a 10' },
    'Ioun Stone of Regeneration': { note: '15 Hit Points in a Short Rest (an hour)' },
    'Ring of Regeneration': { note: '6d6 Hit Points in a Short Rest (1d6 every 10 minutes)' }
  };
  [1, 2, 3].forEach(n => {
    R[`Wraps of Unarmed Power +${n}`] = { fx: unarmed(n), note: `+${n} to hit and damage with Unarmed Strikes` };
    R[`Wand of the War Mage +${n}`] = { fx: [atk(n)], note: `+${n} spell attacks` };
    R[`Rod of the Pact Keeper +${n}`] = { fx: [atk(n)], note: `+${n} spell attacks` };
  });
  Object.entries(BOOKS).forEach(([n, a]) => { R[n] = { use: { study: a }, note: `Use: study it (48 hours) for ${ABILITY_NAMES[a]} +2` }; });

  // name -> spells cast from it: { spell, dc, atk, dawn (uses per dawn), beads, tear }
  const C = IX.CASTS = {
    'Necklace of Fireballs': [{ spell: 'Fireball', dc: 15, beads: true }],
    'Circlet of Blasting': [{ spell: 'Scorching Ray', atk: 5, dawn: 1 }],
    'Wind Fan': [{ spell: 'Gust of Wind', dc: 13, dawn: 1, tear: true }],
    'Helm of Telepathy': [{ spell: 'Detect Thoughts', dc: 13 }, { spell: 'Suggestion', dc: 13, dawn: 1 }],
    'Boots of Levitation': [{ spell: 'Levitate', self: true }],
    'Ring of Jumping': [{ spell: 'Jump', self: true }],
    'Hat of Disguise': [{ spell: 'Disguise Self' }],
    'Helm of Comprehending Languages': [{ spell: 'Comprehend Languages' }],
    'Ring of Telekinesis': [{ spell: 'Telekinesis' }],
    'Cape of the Mountebank': [{ spell: 'Dimension Door', dawn: 1 }],
    'Driftglobe': [{ spell: 'Light' }, { spell: 'Daylight', dawn: 1 }],
    'Sending Stones': [{ spell: 'Sending', dawn: 1 }],
    'Plate Armor of Etherealness': [{ spell: 'Etherealness', dawn: 1, self: true }],
    'Sylvan Talon': [{ spell: 'Message', dawn: 1 }]
  };
  Object.keys(C).forEach(n => { R[n] = R[n] || { note: 'Use: cast ' + C[n].map(c => c.spell).join(' or ') + ' from it' }; R[n].use = { cast: true }; });

  // ---------- the item list ----------
  const BYNAME = new Map(Object.keys(R).map(n => [norm(n), n]));
  IX.enrich = () => {
    let n = 0;
    Object.values(E.ITEMS || {}).forEach(def => {
      const k = BYNAME.get(norm(def && def.name)); if (!k || def.ifx) return;
      const r = R[k]; def.ifx = k; n++;
      if (r.fx) def.fx = [].concat(def.fx || [], r.fx.filter(x => !(def.fx || []).some(y => y.type === x.type && y.target === x.target)));
      if (r.weapon && !def.weapon) def.weapon = Object.assign({}, r.weapon);
      if (r.use && !def.use) def.use = Object.assign({ act: 'none' }, r.use);
      def.text = `${String(def.text || '').replace(/\s+$/, '')} Applied by the app: ${r.note}.`;
    });
    return n;
  };
  IX.enrich();
  ['register', 'importJSON'].forEach(k => {                             // a pack registered or imported later (Settings → content packs)
    const f = E.content && E.content[k]; if (typeof f !== 'function') return;
    E.content[k] = function () { const out = f.apply(this, arguments); try { IX.enrich(); } catch (e) {} return out; };
  });

  // ---------- reading ----------
  const isMe = d => !d || d === S;
  const invOf = d => (isMe(d) ? S.inventory : d.inventory) || [];
  const carried = i => i && (i.qty === undefined || (parseInt(i.qty) || 0) > 0);
  const defOf = i => (window.FX && FX.itemDef ? FX.itemDef(i) : null);
  const ruleOf = i => { const d = defOf(i); return d && d.ifx ? d.ifx : null; };
  const live = i => { if (!carried(i) || i.equipped === false || i.worn === false) return false; const d = defOf(i); return !d || !d.attune || !!i.attuned; };
  // the inventory line of an item that works now (carried, worn, attuned when it needs it)
  IX.entry = (name, d) => invOf(d).find(i => ruleOf(i) === name && live(i)) || null;
  IX.active = (name, d) => !!IX.entry(name, d);
  const fxOf = d => { const o = isMe(d) ? S : d; o.fx = o.fx || {}; return o.fx; };
  const state = d => { const f = fxOf(d); const s = f.items || (f.items = {}); s.dawn = s.dawn || {}; s.on = s.on || {}; return s; };
  IX.state = state;
  const refresh = () => {
    if (window.FX && FX.invalidate) FX.invalidate();
    if (typeof renderInventory === 'function') renderInventory();
    if (typeof refreshSheet === 'function') try { refreshSheet(); } catch (e) {}
    if (typeof renderPlay === 'function') renderPlay();
    if (typeof saveData === 'function') saveData();
    if (window.Battle && Battle.render) Battle.render();
  };
  const inFight = () => !!(S.combat && S.combat.active && window.Battle);
  const myTurn = () => String((S.combat.order[S.combat.turn] || {}).id) === String(P.activeId);
  const condWhy = kind => (typeof pcRestrictions === 'function' && typeof blockReason === 'function' ? blockReason(pcRestrictions(), [kind]) || '' : '');
  const costWhy = cost => {
    if (cost === 'free' || cost === 'none') return '';
    const c = condWhy(cost === 'bonus' ? 'bonus' : 'action'); if (c) return c;
    if (!inFight()) return '';
    if (!myTurn()) return 'it is not your turn';
    const t = Battle.turn();
    if (cost === 'bonus') return t.bonus ? 'no Bonus Action left this turn' : '';
    return t.action && !(t.extraActions > 0) ? 'no action left this turn' : '';
  };
  const spend = cost => {
    if (!inFight() || cost === 'free' || cost === 'none') return;
    if (cost === 'bonus') { if (FX.useBonus) FX.useBonus(); else Battle.turn().bonus = true; return; }
    const t = Battle.turn(); if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--;
  };

  // ---------- speeds on the map ----------
  const memo = new WeakMap();
  // sp: the speeds typed in the Speed box ({ walk, fly, climb, swim, burrow, hover }); returns them with the items'
  // real: only true Swim Speeds (underwater combat, js/situations.js): the Ring of Water Walking's "swim" is walking on the water
  // d0: the sheet data to read the items from instead of member k's (js/combat.js boxSpeeds)
  IX.speeds = (k, sp, real, d0) => {
    let d = d0 || S;
    if (!d0 && String(k) !== String(P.activeId)) { const m = typeof memberById === 'function' ? memberById(k) : null; if (!m) return sp; d = m.id === P.activeId ? S : memberData(m); }
    const inv = invOf(d), on = ((d.fx || {}).items || {}).on || {}, key = inv.map(i => `${i.itemId || i.name}~${i.qty}~${i.attuned ? 1 : 0}~${i.worn === false ? 0 : 1}~${i.equipped === false ? 0 : 1}`).join('|') + '#' + Object.keys(on).join(',') + (real ? '#real' : '');
    let add = memo.get(inv);
    if (!add || add.key !== key) {
      const v = {};
      inv.forEach(i => { const n = ruleOf(i), r = n && R[n]; if (!r || !r.move || !live(i) || (r.toggle && !on[n]) || (real && r.notSwim)) return; Object.entries(r.move).forEach(([m, f]) => { v[m] = v[m] || []; v[m].push(f); }); });
      add = { key, v }; memo.set(inv, add);
    }
    if (!Object.keys(add.v).length) return sp;
    const out = Object.assign({}, sp);
    Object.entries(add.v).forEach(([m, list]) => list.forEach(f => { const n = f === 'walk' ? sp.walk : f; if (n > (out[m] || 0)) out[m] = n; }));
    return out;
  };

  // ---------- when a monster attacks the character on screen ----------
  const HELD_OFF = ['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified', 'restrained', 'grappled'];
  const condOn = n => { const c = S.conditions && S.conditions[n]; return !!c && (typeof c !== 'object' || c.on !== false); };
  IX.displaced = () => IX.active('Cloak of Displacement') && !state().hurt && !HELD_OFF.some(condOn);
  IX.adamantine = () => {
    const pc = window.Armor && Armor.piece ? Armor.piece(S) : null, cat = String(S.armor || '').toLowerCase();
    if (pc && pc.line && /adamantine/i.test(pc.line.name) && ['medium', 'heavy'].includes(pc.cat)) return pc.line.name;
    return IX.active('Adamantine Armor') && ['medium', 'heavy'].includes(cat) ? 'Adamantine Armor' : '';
  };
  // { dis: [], ac, acWhy, noCrit }
  IX.defense = (e, a, ranged) => {
    const out = { dis: [], ac: 0, acWhy: '', noCrit: '' };
    try {
      if (IX.displaced()) out.dis.push('Cloak of Displacement');
      if (ranged && S.shield && IX.active('Arrow-Catching Shield')) { out.ac = 2; out.acWhy = 'Arrow-Catching Shield +2'; }
      out.noCrit = IX.adamantine();
    } catch (err) { console.error('ItemFX.defense', err); }
    return out;
  };
  // the Cloak of Displacement stops when you take damage, until the start of your next turn
  wrap('damagePlayer', function (o, a) {
    const before = (parseInt($('charHP').value) || 0) + (parseInt($('charTempHP').value) || 0);
    const res = o.apply(this, a);
    try {
      const after = (parseInt($('charHP').value) || 0) + (parseInt($('charTempHP').value) || 0);
      if (after < before && IX.active('Cloak of Displacement') && !state().hurt) { state().hurt = true; logMsg(`🌫️ ${who()} ${verbFor(who(), 'takes')} damage: the **Cloak of Displacement**'s illusion fails until the start of ${who() === 'You' ? 'your' : 'their'} next turn.`); }
    } catch (e) {}
    return res;
  });
  if (window.FX && FX.turnStart) {
    const ts = FX.turnStart;
    FX.turnStart = function () { try { const s = state(); if (s.hurt) delete s.hurt; } catch (e) {} return ts.apply(this, arguments); };
  }
  // Shield of Missile Attraction: Resistance to a ranged attack's damage (not twice with a Resistance you have)
  if (window.FX && FX.incoming) {
    const inc = FX.incoming;
    FX.incoming = function (parts, ctx, ...rest) {
      ctx = ctx || {};
      if (!(ctx.attack && ctx.melee === false && S.shield && IX.active('Shield of Missile Attraction'))) return inc.call(this, parts, ctx, ...rest);
      const p = FX.profile(), aura = FX.partyAura ? FX.partyAura() : { resist: [] };
      const have = p.resist.concat(aura.resist || [], window.SpellFX && SpellFX.resist ? SpellFX.resist() : []);
      let halved = false;
      const next = (parts || []).map(x => {
        const t = String(x.type || '').toLowerCase();
        if (have.includes(t) || have.includes('all') || p.immune.includes(t)) return x;
        halved = true; return Object.assign({}, x, { amount: Math.floor((parseInt(x.amount) || 0) / 2) });
      });
      const out = inc.call(this, next, ctx, ...rest);
      if (halved && out && out.notes) out.notes.unshift('Shield of Missile Attraction: Resistance to a ranged attack');
      return out;
    };
  }

  // ---------- dawn, rests ----------
  const dawn = (quiet) => { const s = state(); const had = Object.keys(s.dawn).length || s.clock === 'used'; s.dawn = {}; if (s.clock === 'used') delete s.clock; if (s.wingsCool) delete s.wingsCool; s.speedLeft = 100; return had; };
  IX.dawn = dawn;
  if (window.FX && FX.rest) {
    const rest = FX.rest;
    FX.rest = function (kind) {
      const res = rest.apply(this, arguments);
      try {
        const s = state();
        if (kind === 'long') { dawn(); delete s.on['Broom of Flying']; delete s.on['Wings of Flying']; delete s.hurt; }
        if (kind === 'short') {
          if (s.wingsCool) s.wingsCool = Math.max(0, s.wingsCool - 1) || undefined;
          const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0, bits = [];
          if (hp >= 1 && hp < max) {
            let gain = 0;
            if (IX.active('Ioun Stone of Regeneration')) { gain += 15; bits.push('Ioun Stone of Regeneration 15'); }
            if (IX.active('Ring of Regeneration')) { const r = rollDice('6d6'); gain += r.total; bits.push(`Ring of Regeneration ${r.text} = ${r.total}`); }
            if (gain) {
              const next = Math.min(max, hp + gain); $('charHP').value = next; if (typeof hpChanged === 'function') hpChanged(true);
              logMsg(`💚 **${who()} ${verbFor(who(), 'regenerates')}** over the hour of the Short Rest: ${bits.join(', ')}: **+${next - hp} HP** (${next}/${max}).`);
            }
          }
        }
      } catch (e) { console.error('ItemFX rest', e); }
      return res;
    };
  }
  if (window.Gifts && Gifts.day) { const day = Gifts.day; Gifts.day = function () { try { dawn(); } catch (e) {} return day.apply(this, arguments); }; }

  // ---------- switches: Broom, Wings, invisibility, Boots of Speed ----------
  const hasCond = n => condOn(n);
  IX.toggle = name => {
    const r = R[name], s = state(); if (!r || !r.toggle) return false;
    if (!IX.active(name)) { logMsg(`🚫 ${who()} ${verbFor(who(), "isn't")} wearing the ${name}${(defOf({ name }) || {}).attune ? ' (or isn\'t attuned to it)' : ''}.`); return false; }
    const on = name === 'Ring of Invisibility' || name === 'Cloak of Invisibility' ? hasCond('invisible') && (S.conditions.invisible.source === name)
      : name === 'Boots of Speed' ? (S.effects || []).some(x => x.name === 'Boots of Speed') : !!s.on[name];
    const cost = on && name !== 'Boots of Speed' ? 'free' : r.toggle;
    if (!on && name === 'Wings of Flying' && s.wingsCool) { logMsg(`🚫 The Wings of Flying can't be used again for ${s.wingsCool} more hour${s.wingsCool === 1 ? '' : 's'} (a Short Rest counts 1, a Long Rest all).`); return false; }
    if (!on && name === 'Boots of Speed' && (s.speedLeft === undefined ? 100 : s.speedLeft) <= 0) { logMsg('🚫 The Boots of Speed have no time left until a Long Rest (10 minutes in all).'); return false; }
    const why = costWhy(cost); if (why) { logMsg(`🚫 ${who()} can't use the ${name}: ${why}.`); return false; }
    spend(cost);
    if (name === 'Broom of Flying' || name === 'Wings of Flying') {
      if (on) {
        delete s.on[name];
        if (name === 'Wings of Flying') { s.wingsCool = rollDice('1d12').total; }
        logMsg(`🪶 ${who()} ${name === 'Broom of Flying' ? `${verbFor(who(), 'gets')} off the Broom of Flying` : `${verbFor(who(), 'folds')} the Wings of Flying: they can't be used again for **${s.wingsCool} hour${s.wingsCool === 1 ? '' : 's'}**`}. No Fly Speed from it now.`);
        if (window.Terrain && Terrain.checkFalls) { if (window.FX && FX.invalidate) FX.invalidate(); try { Terrain.checkFalls(); } catch (e) {} }   // flying high up with no other Fly Speed: a fall
      } else {
        s.on[name] = true;
        logMsg(name === 'Broom of Flying' ? `🧹 **${who()} ${verbFor(who(), 'rides')} the Broom of Flying**: Fly Speed 50 ft (30 ft carrying over 200 lb). Choose 🕊️ Fly on the map to use it.` : `🪽 **${who()} ${verbFor(who(), 'spreads')} the Wings of Flying** (Magic action): Fly Speed 60 ft for 1 hour. Choose 🕊️ Fly on the map to use it. Fold them with the same button.`);
      }
    } else if (name === 'Ring of Invisibility' || name === 'Cloak of Invisibility') {
      if (on) { setCondition('invisible', false, 'manual', null, true); logMsg(`👁️ ${who()} ${verbFor(who(), name === 'Ring of Invisibility' ? 'ends the Ring of Invisibility' : 'pulls the hood of the Cloak of Invisibility down')}: visible again.`); }
      else { setCondition('invisible', true, name, null, true); logMsg(`👻 **${who()} ${verbFor(who(), 'turns')} Invisible** (${name}, Magic action)${name === 'Ring of Invisibility' ? ': until attacking, casting a spell, or ending it.' : ': until pulling the hood down (up to 2 hours a day).'}`); }
    } else if (name === 'Boots of Speed') {
      const fx = S.effects || (S.effects = []), cur = fx.find(x => x.name === 'Boots of Speed');
      if (cur) { s.speedLeft = Math.max(0, parseInt(cur.rounds) || 0); S.effects = fx.filter(x => x !== cur); logMsg(`👢 ${who()} ${verbFor(who(), 'clicks')} the heels again: the **Boots of Speed** stop (${s.speedLeft} round${s.speedLeft === 1 ? '' : 's'} of 100 left until a Long Rest).`); }
      else {
        const left = s.speedLeft === undefined ? 100 : s.speedLeft, base = FX.speed();
        if (window.Spells && Spells.addEffect) Spells.addEffect(P.activeId, { name: 'Boots of Speed', mods: { speedBonus: base }, source: P.activeId, conc: false, rounds: left });
        s.speedLeft = left;
        logMsg(`👢 **${who()} ${verbFor(who(), 'clicks')} the heels of the Boots of Speed** (Bonus Action): Speed doubled (+${base} ft) for up to ${left} round${left === 1 ? '' : 's'}. Opportunity Attacks against ${who() === 'You' ? 'you' : 'them'} have Disadvantage (not applied by the app).`);
      }
    }
    refresh(); return true;
  };
  // the sheet's weapons that are an attuned blade to light (Flame Tongue)
  const flames = () => { const E = window.SRDEngine && SRDEngine.features; if (!E || !E.ignites || !E.weaponItem) return []; const d = { inventory: S.inventory || [] };
    return (S.weapons || []).map(w => ({ w, mi: E.weaponItem(d, w) })).filter(x => x.mi && x.mi.active && E.ignites(x.mi.def)); };
  IX.flame = id => {
    const w = (S.weapons || []).find(x => String(x.id) === String(id)); if (!w) return false;
    const why = costWhy('bonus'); if (why) { logMsg(`🚫 ${who()} can't ${w.lit ? 'put out' : 'light'} the ${w.name}: ${why}.`); return false; }
    spend('bonus'); w.lit = !w.lit;
    logMsg(w.lit ? `🔥 **${who()} ${verbFor(who(), 'lights')} the ${w.name}** (Bonus Action): its hits deal the extra Fire damage, and it sheds Bright Light in a 40-foot radius.` : `💨 ${who()} ${verbFor(who(), 'puts')} out the ${w.name} (Bonus Action): no extra Fire damage.`);
    if (window.FX && FX.invalidate) FX.invalidate();
    refresh(); return true;
  };
  // the Ring of Invisibility ends when its wearer attacks or casts a spell
  if (window.SpellFX && SpellFX.acted) {
    const acted = SpellFX.acted;
    SpellFX.acted = function (why) {
      const c = S.conditions && S.conditions.invisible;
      if (c && c.source === 'Ring of Invisibility') { setCondition('invisible', false, 'manual', null, true); logMsg(`👻 ${who()} ${verbFor(who(), why)}: the **Ring of Invisibility**'s invisibility ends.`); }
      return acted.apply(this, arguments);
    };
  }

  // ---------- Clockwork Amulet ----------
  IX.clock = () => {
    const s = state();
    if (!IX.active('Clockwork Amulet')) { logMsg(`🚫 ${who()} ${verbFor(who(), 'has')} no Clockwork Amulet.`); return false; }
    if (s.clock === 'used') { logMsg('🚫 The Clockwork Amulet has been used since the last dawn.'); return false; }
    s.clock = s.clock === 'armed' ? undefined : 'armed';
    logMsg(s.clock ? `⚙️ **Clockwork Amulet** ready: ${whose(who())} next attack roll uses a 10 instead of rolling the d20.` : '⚙️ Clockwork Amulet put away: the next attack roll is rolled.');
    refresh(); return true;
  };
  wrap('d20Test', function (o, a) {
    const r = o.apply(this, a);
    try {
      const s = S.fx && S.fx.items;
      if (a[0] === 'attack' && s && s.clock === 'armed' && r && !r.autoFail && IX.active('Clockwork Amulet')) {
        s.clock = 'used';
        r.roll = 10; r.nat20 = false; r.nat1 = false; r.raw = `(10: Clockwork Amulet, no roll)`;
        if (typeof saveData === 'function') saveData();
      }
    } catch (e) {}
    return r;
  });

  // ---------- Manuals and Tomes ----------
  IX.study = id => {
    const entry = (S.inventory || []).find(i => String(i.id) === String(id)); if (!entry) return false;
    const def = defOf(entry), a = def && def.use && def.use.study; if (!a) return false;
    if (inFight()) { logMsg(`🚫 Studying the ${def.name} takes 48 hours over 6 days: not in a fight.`); return false; }
    const el = $(`stat${cap(a)}`); if (!el) return false;
    const cur = parseInt(el.value) || 10, to = Math.min(30, cur + 2);
    el.value = to;
    if (window.FX && FX.syncItemScores) try { FX.syncItemScores(); } catch (e) {}
    entry.qty = (parseInt(entry.qty) || 1) - 1;
    if (entry.qty <= 0) { entry.qty = 1; entry.name = `${def.name} (read: no magic for a century)`; delete entry.itemId; delete entry.attuned; }
    else S.inventory.push({ id: typeof newId === 'function' ? newId() : Date.now(), name: `${def.name} (read: no magic for a century)`, qty: 1 });
    logMsg(`📖 **${who()} ${verbFor(who(), 'studies')} the ${def.name}** for 48 hours over 6 days: ${ABILITY_NAMES[a]} ${cur} → **${to}**, and its maximum rises by 2. The book loses its magic for a century.`);
    refresh(); return true;
  };

  // ---------- spells from items ----------
  const findSpell = n => { try { return n ? E.findSpell(n) : null; } catch (e) { return null; } };
  const costOf = sp => (['action', 'bonus'].includes(sp.castTime) ? sp.castTime : sp.castTime === 'reaction' ? 'reaction' : 'long');
  const numbers = c => {
    const pb = typeof profBonus === 'function' ? profBonus() : 2, ab = ($('spellAbility') || {}).value || '';
    const own = ab && typeof spellDC === 'function' ? { dc: spellDC(), atk: pb + abilMod(ab) + (typeof spellAtkBonus === 'function' ? spellAtkBonus() : 0) } : (() => { const m = Math.max(abilMod('int'), abilMod('wis'), abilMod('cha')); return { dc: 8 + pb + m, atk: pb + m }; })();
    return { dc: c.dc || own.dc, atk: c.atk !== undefined ? c.atk : own.atk };
  };
  const usedToday = (name, i) => state().dawn[`${name}#${i}`] || 0;
  const beadsOf = entry => { if (entry.beads === undefined) { const r = rollDice('1d6+3'); entry.beads = r.total; logMsg(`📿 The **Necklace of Fireballs** has **${entry.beads} beads** (${r.text}).`); } return entry.beads; };
  // why an item's spell can't be cast now ('' when it can)
  IX.castWhy = (name, i, n = 1) => {
    const c = (C[name] || [])[i]; if (!c) return 'no such spell';
    const entry = IX.entry(name); if (!entry) return `${who()} ${verbFor(who(), "isn't")} wearing the ${name}${(defOf({ name }) || {}).attune ? ' or isn\'t attuned to it' : ''}`;
    const sp = findSpell(c.spell); if (!sp) return `${c.spell} is not in the app's spell list`;
    if (c.dawn && !c.tear && usedToday(name, i) >= c.dawn) return `${c.spell} has been cast from it since the last dawn`;
    if (c.beads) { if ((entry.beads === undefined ? 4 : entry.beads) < n) return `only ${entry.beads} bead${entry.beads === 1 ? '' : 's'} left`; if ((parseInt(sp.level) || 3) + n - 1 > 9) return 'at most 7 beads at once (level 9)'; }
    const cost = costOf(sp);
    if (cost === 'long' && inFight()) return `${sp.name} takes ${sp.castTimeText || sp.castTime} to cast: not in a fight`;
    if (cost === 'reaction') return `${sp.name} is cast as a Reaction`;
    if (inFight()) { const w = costWhy(cost); if (w) return w; }
    return '';
  };
  const temp = s => s.itemCast !== undefined || (s.fromItem && !(S.concentration && S.concentration.spell === s.name));
  IX.cleanup = () => { if ((S.spells || []).some(temp)) { S.spells = S.spells.filter(s => !temp(s)); if (typeof renderSpells === 'function') renderSpells(); } };
  IX.cast = (name, i, n = 1) => {
    i = parseInt(i) || 0; n = Math.max(1, parseInt(n) || 1);
    const entry = IX.entry(name); if (entry && (C[name] || [])[i] && C[name][i].beads) beadsOf(entry);
    const why = IX.castWhy(name, i, n); if (why) { logMsg(`🚫 ${who()} can't cast from the ${name}: ${why}.`); return false; }
    const c = C[name][i], sp = findSpell(c.spell);
    launch(sp, { name, i, n });
    return true;
  };
  // A spell from another source with no slot and no components (a Bastion's Charm, js/bastion.js):
  // o = { from: 'the Sanctuary Charm', dc, atk (else the character's own), up (cast that many levels higher), done() once it is really cast }
  const FREE = {};
  IX.castFree = (spell, o = {}) => {
    const sp = findSpell(spell); if (!sp) { logMsg(`🚫 ${spell} is not in the app's spell list.`); return false; }
    const cost = costOf(sp);
    const why = cost === 'long' && inFight() ? `${sp.name} takes ${sp.castTimeText || sp.castTime} to cast: not in a fight` : cost === 'reaction' ? `${sp.name} is cast as a Reaction` : inFight() ? costWhy(cost) : '';
    if (why) { logMsg(`🚫 ${who()} can't cast ${sp.name} from ${o.from || 'it'}: ${why}.`); return false; }
    const key = 'f' + Date.now() + Math.floor(Math.random() * 1000); FREE[key] = o;
    launch(sp, { free: key }); return true;
  };
  function launch(sp, cast) {
    const lvl = parseInt(sp.level) || 0;
    IX.cleanup();
    const id = 9800000 + Math.floor(Math.random() * 90000);
    S.spells.push({ id, name: sp.name, level: lvl ? String(lvl) : 'C', prepared: true, itemCast: cast });
    if (inFight() && Battle.castUI) {
      const sl = lvl ? S.spellSlots[lvl] : null, keep = sl ? { max: sl.max, used: sl.used } : null, t = Battle.turn(), ss = t.slotSpell;
      try { if (sl) { sl.used = parseInt(sl.used) || 0; sl.max = sl.used + 1; } t.slotSpell = false; Battle.castUI(id); } finally { if (sl) { sl.max = keep.max; sl.used = keep.used; } t.slotSpell = ss; }
    } else window.castSpell(id);
  }
  wrap('castSpell', function (o, a) {
    const id = a[0], s = (S.spells || []).find(x => x.id === id);
    if (s && s.fromItem) {                                                         // an item's spell that attacks again later: the same numbers
      if (!(a[1] && a[1].repeat) || !(S.concentration && S.concentration.spell === s.name)) { IX.cleanup(); return false; }
      const dcR = window.spellDC; try { window.spellDC = () => s.fromItem.dc; Spells.scroll = s.fromItem; return o.apply(this, a); } finally { window.spellDC = dcR; Spells.scroll = null; }
    }
    if (!s || s.itemCast === undefined) return o.apply(this, a);
    const { name, i, n, free } = s.itemCast, fo = free ? FREE[free] : null;
    if (free && !fo) { IX.cleanup(); return false; }
    const c = fo ? { dc: fo.dc, atk: fo.atk } : (C[name] || [])[i], entry = fo ? null : IX.entry(name);
    if (!fo) {
      if (!c || !entry) { IX.cleanup(); logMsg(`🚫 The ${name} is gone.`); return false; }
      const why = IX.castWhy(name, i, n);
      if (why && !/turn|action/.test(why)) { IX.cleanup(); logMsg(`🚫 ${who()} can't cast from the ${name}: ${why}.`); return false; }
    }
    const base = s.level === 'C' ? 0 : parseInt(s.level) || 0, lvl = base ? Math.min(9, base + (c.beads ? n - 1 : 0) + ((fo && fo.up) || 0)) : 0, nb = numbers(c);
    const sl = lvl ? S.spellSlots[lvl] : null, keep = sl ? { max: sl.max, used: sl.used } : null;
    const t = inFight() ? Battle.turn() : null, ss = t ? t.slotSpell : undefined;
    const dc0 = window.spellDC, c0 = Spells.castCount || 0, from = fo ? fo.from || 'a gift' : c.beads ? `the Necklace of Fireballs, ${n} bead${n === 1 ? '' : 's'}` : `the ${name}`; let res;
    try {
      if (sl) { sl.used = parseInt(sl.used) || 0; sl.max = sl.used + 1; }        // the item stands in for the slot
      if (t) t.slotSpell = false;                                                 // and is not the turn's one spell with a slot
      window.spellDC = () => nb.dc; Spells.scroll = { dc: nb.dc, atk: nb.atk, name: s.name, from };
      res = o.call(this, id, Object.assign({}, a[1] || {}, lvl ? { slot: lvl } : {}));
    } finally {
      window.spellDC = dc0; Spells.scroll = null;
      if (sl) { sl.max = keep.max; sl.used = keep.used; }
      if (t) t.slotSpell = ss;
    }
    if ((Spells.castCount || 0) > c0 && fo) {
      const inf = Spells.info ? Spells.info(s) : null;
      if (inf && inf.repeat && S.concentration && S.concentration.spell === s.name) { delete s.itemCast; s.fromItem = { dc: nb.dc, atk: nb.atk, name: s.name, from }; }
      else S.spells = S.spells.filter(x => x !== s);
      delete FREE[free];
      logMsg(`🪄 Cast from ${from}: save DC ${nb.dc}, spell attack ${fmtMod(nb.atk)}, no spell slot, no components.`);
      try { if (fo.done) fo.done(); } catch (e) { console.error(e); }
      if (typeof renderSpellSlots === 'function') renderSpellSlots();
      refresh();
    } else if ((Spells.castCount || 0) > c0) {                                    // really cast (not only a target picker opened)
      const st = state(), k = `${name}#${i}`, uses = (st.dawn[k] || 0) + 1; st.dawn[k] = uses;
      const bits = [`save DC ${nb.dc}`, `spell attack ${fmtMod(nb.atk)}`, 'no spell slot, no components'];
      let gone = '';
      if (c.beads) { entry.beads = Math.max(0, beadsOf(entry) - n); bits.push(entry.beads ? `${entry.beads} bead${entry.beads === 1 ? '' : 's'} left` : 'the last bead: the necklace is a plain chain now'); if (!entry.beads) gone = 'beads'; }
      if (c.tear && uses > 1) {
        const chance = 20 * (uses - 1), r = die(100);
        if (r <= chance) { gone = 'torn'; bits.push(`d100 ${r} ≤ ${chance}%: the fan **tears** and is useless`); } else bits.push(`d100 ${r} > ${chance}%: the fan holds`);
      } else if (c.dawn) bits.push(c.tear ? 'again before dawn risks tearing it' : 'not again until dawn');
      const inf = Spells.info ? Spells.info(s) : null;
      if (inf && inf.repeat && S.concentration && S.concentration.spell === s.name) { delete s.itemCast; s.fromItem = { dc: nb.dc, atk: nb.atk, name: s.name, from }; }
      else S.spells = S.spells.filter(x => x !== s);
      if (gone) { entry.qty = (parseInt(entry.qty) || 1) - 1; if (entry.qty <= 0) S.inventory = S.inventory.filter(x => x !== entry); else delete entry.beads; }
      logMsg(`🪄 Cast from ${from}: ${bits.join(', ')}.`);
      if (typeof renderSpellSlots === 'function') renderSpellSlots();
      refresh();
    }
    return res;
  });
  ['nextTurn', 'endCombat', 'switchMember', 'takeLongRest'].forEach(nm => wrap(nm, function (o, a) { try { IX.cleanup(); } catch (e) {} return o.apply(this, a); }));

  // ---------- the Use button (Inventory) and the item window ----------
  if (window.FX && FX.useItem) {
    const useItem = FX.useItem;
    FX.useItem = function (id) {
      const entry = (S.inventory || []).find(i => String(i.id) === String(id)), def = entry ? defOf(entry) : null, u = def && def.use;
      if (u && u.study) return IX.study(id);
      if (u && u.cast) { IX.open(def.ifx); return false; }
      return useItem.apply(this, arguments);
    };
  }
  IX.open = name => {
    const list = (C[name] || []), entry = IX.entry(name);
    if (!entry) { logMsg(`🚫 ${who()} ${verbFor(who(), "isn't")} wearing the ${name}${(defOf({ name }) || {}).attune ? ' or isn\'t attuned to it' : ''}.`); return; }
    if (list.some(c => c.beads)) beadsOf(entry);
    const rows = list.map((c, i) => {
      const why = IX.castWhy(name, i), nb = numbers(c), sp = findSpell(c.spell);
      const left = c.beads ? `${entry.beads} bead${entry.beads === 1 ? '' : 's'}` : c.dawn ? `${Math.max(0, c.dawn - usedToday(name, i))} of ${c.dawn} left today${c.tear && usedToday(name, i) >= c.dawn ? ` (again: ${20 * usedToday(name, i)}% to tear)` : ''}` : 'at will';
      const beads = c.beads && entry.beads > 1 ? ` <select id="ifxBeads">${Array.from({ length: Math.min(entry.beads, 7) }, (_, k) => `<option value="${k + 1}">${k + 1} bead${k ? 's' : ''} (level ${3 + k})</option>`).join('')}</select>` : '';
      return `<div class="tracker-item" style="display:block"><strong>${esc(c.spell)}</strong> <span class="tiny muted">${esc(left)} · DC ${nb.dc} · attack ${fmtMod(nb.atk)}${sp ? ` · ${esc(sp.castTimeText || sp.castTime || '')}` : ''}${c.self ? ' · on yourself' : ''}</span>
        <div class="tiny" style="margin-top:3px">${beads} <button class="mini-btn" data-ifx="${i}" ${why ? `disabled title="${esc(why)}"` : ''}>Cast</button>${why ? ` <span class="muted">${esc(why)}</span>` : ''}</div></div>`;
    }).join('');
    openModal(`🪄 ${name}`, `<p class="tiny muted">${esc((defOf({ name }) || {}).text || '')}</p>${rows}<p class="tiny muted">No spell slot and no components. The item's save DC and attack bonus when it has them, else ${esc(whose(who()))} own.</p>`);
    document.querySelectorAll('#modalContent [data-ifx]').forEach(b => { b.onclick = () => { const n = $('ifxBeads') ? $('ifxBeads').value : 1; closeModal(); IX.cast(name, b.dataset.ifx, n); }; });
  };

  // ---------- Weapons list rows for magic staffs and rods ----------
  IX.reconcile = () => {
    // an item taken off (or no longer attuned) ends what it was doing
    const inv = S.conditions && S.conditions.invisible;
    if (inv && /^(Ring|Cloak) of Invisibility$/.test(inv.source) && !IX.active(inv.source)) { setCondition('invisible', false, 'manual', null, true); logMsg(`👁️ Without the ${inv.source}, ${who()} ${verbFor(who(), 'is')} visible again.`); }
    const bs = (S.effects || []).find(x => x.name === 'Boots of Speed');
    if (bs && !IX.active('Boots of Speed')) { state().speedLeft = Math.max(0, parseInt(bs.rounds) || 0); S.effects = S.effects.filter(x => x !== bs); logMsg(`👢 Without the Boots of Speed, ${whose(who())} Speed is back to normal.`); }
    if (!window.FX || !FX.weaponRowFor) return;
    (S.inventory || []).forEach(i => {
      const n = ruleOf(i), r = n && R[n]; if (!r || !r.weapon || i.ifxRow || !carried(i)) return;
      const def = defOf(i); i.ifxRow = true;
      if ((S.weapons || []).some(w => !w.placeholder && (w.itemId === def.id || norm(w.name).includes(norm(def.name))))) return;
      const row = FX.weaponRowFor(def); if (!row) return;
      S.weapons = (S.weapons || []).filter(w => !w.placeholder); S.weapons.push(row);
      logMsg(`⚔️ Added **${row.name}** to ${whose(who())} weapons (${r.note}${def.attune ? ', while attuned' : ''}).`);
      if (typeof renderWeapons === 'function') renderWeapons();
    });
  };
  let busy = false;
  wrap('renderInventory', function (o, a) { if (!busy) { busy = true; try { IX.reconcile(); } catch (e) { console.error('ItemFX.reconcile', e); } finally { busy = false; } } return o.apply(this, a); });

  // ---------- buttons among the character's actions ----------
  const SHORT = n => n.replace(/^(Ring|Cloak|Boots|Helm|Hat|Cape|Plate Armor) of (the )?/, '');
  IX.extras = () => {
    const out = [];
    try {
      const s = state(), worn = new Set((S.inventory || []).filter(live).map(ruleOf).filter(Boolean));
      // Flame Tongue: a Bonus Action lights the blade (its extra Fire damage, engine/features.js) and another puts it out
      flames().forEach(({ w, mi }) => out.push({ id: `fx:Item flame ${w.id}`, name: w.lit ? `Put out ${w.name}` : `Light ${w.name}`, cost: 'bonus', own: true, on: !!w.lit, icon: '🔥', text: `${mi.def.name}: a Bonus Action ${w.lit ? 'puts the flames out (no extra Fire damage)' : 'lights the blade: its hits deal the extra Fire damage until you put it out'}.`, run: () => IX.flame(w.id) }));
      if (!worn.size) return out;
      Object.keys(C).forEach(name => {
        if (!worn.has(name)) return;
        C[name].forEach((c, i) => {
          const sp = findSpell(c.spell); if (!sp) return;
          const cost = costOf(sp); if (cost === 'long' || cost === 'reaction') return;
          if (IX.castWhy(name, i) && !/turn|action/.test(IX.castWhy(name, i))) return;
          out.push({ id: `fx:Item ${name} ${i}`, name: `${SHORT(name)}: ${c.spell}`, cost, own: true, spends: true, icon: '🪄', text: `${name}: cast ${c.spell} with no spell slot and no components${c.beads ? ' (one bead; the Inventory\'s Use button throws several)' : ''}.`, run: () => c.beads ? IX.open(name) : IX.cast(name, i) });
        });
      });
      ['Broom of Flying', 'Wings of Flying', 'Ring of Invisibility', 'Cloak of Invisibility', 'Boots of Speed'].forEach(name => {
        if (!worn.has(name)) return;
        const r = R[name], on = name === 'Boots of Speed' ? (S.effects || []).some(x => x.name === name) : /Invisibility/.test(name) ? !!(S.conditions.invisible && S.conditions.invisible.source === name) : !!s.on[name];
        out.push({ id: `fx:Item ${name}`, name: name === 'Broom of Flying' ? (on ? 'Get off the broom' : 'Ride the broom') : `${SHORT(name)}${on ? ' (end)' : ''}`, cost: on && name !== 'Boots of Speed' ? 'free' : r.toggle, own: true, spends: true, on, icon: '🪄', text: `${name}: ${r.note}.`, run: () => IX.toggle(name) });
      });
      if (worn.has('Clockwork Amulet') && s.clock !== 'used') out.push({ id: 'fx:Item Clockwork Amulet', name: 'Clockwork Amulet', cost: 'free', own: true, on: s.clock === 'armed', icon: '⚙️', text: 'Once per dawn: your next attack roll uses a 10 instead of rolling the d20.', run: IX.clock });
    } catch (e) { console.error('ItemFX.extras', e); }
    return out;
  };
})();
