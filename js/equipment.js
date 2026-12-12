// =====================================================================
// EQUIPMENT: wearing and wielding (SRD 5.2.1 "Wearing and Wielding Items", "Multiple Items of the Same Kind",
// "Attunement", Armor; Product Definition "Inventory and weapons"). One inventory holds everything carried (the Inventory panel
// of the Character tab); this file says what is worn, what is in hand and what is attuned.
//   S.equip = { v: 1, active: 'melee' | 'ranged',
//     sets:  { melee: { main, off }, ranged: { main, off } }  a weapon row id (S.weapons), or 'i:<inventory id>' for a Shield
//     seenW, seenI: ids already sorted, so a new weapon or item finds its place by itself }
//   One item: a weapon row (what attacks) and its Inventory line (what is carried) are linked by w.invId.
//   Wielding: only the weapons of the two sets are on the action bar (the sets sit in the Character tab's Weapons panel).
//     Attacking with the other set's weapon switches to it. Switching is free, unless it puts on or takes off a Shield:
//     then, in a fight, it takes the Utilize action (the Action), and an attack doesn't make that switch by itself.
//   Hands: a Two-Handed weapon fills both (no off hand); a Versatile weapon uses its larger die while the other hand is empty
//     (engine/features.js weaponProfile asks Equip.hands); two Light weapons in hand give one extra attack as a Bonus Action
//     after the Attack action with one of them, without the ability modifier to damage unless it is negative (Two-Weapon
//     Fighting adds it).
//   Wearing: a worn item's line has worn true (false: carried, it does nothing; engine/features.js itemActive). The SRD's
//     one-of-a-kind limits: one suit of armor, one item of headwear, one cloak, one pair of footwear, one pair of gloves or
//     gauntlets, one pair of bracers. Rings, amulets, belts and robes have no limit. Armor takes 1 to 10 minutes to don or
//     doff, so not in a fight; another worn item takes the Utilize action in a fight.
//   A magic weapon typed on the Weapons list alone gets an Inventory line (linked), so it can be attuned. An item marked held
//   (Frost Brand) works only while its weapon is in the set in hand (engine/features.js itemsOf).
//   Attunement: over a Short Rest focused on that one item (Equip.attune marks it; the end of the next Short Rest does it),
//     at most 3 items (FX.attuneMax), never two copies of one item; ending it voluntarily takes a Short Rest too.
//   Old saves: the first melee and the first ranged weapon fill the sets (a Thrown weapon the ranged set when there is no
//     ranged weapon), the Shield (or a second Light weapon) the melee off hand; carried worn items stay worn within the limits.
//     Saves made with the earlier worn slots keep what was worn (the slots are dropped).
//   Nick (the mastery of the weapon making the extra attack): that attack is part of the Attack action instead of a Bonus
//     Action. Either way the extra attack is made once per turn (turn.lightExtra).
// Not covered: paired items worn singly, the Adventure page's
// companions (engine/core.js uses every weapon), the minutes armor takes outside a fight (only told in the log).
//   Equip.ensure()  S.equip, made or tidied     Equip.wielded()  the weapon rows in the two sets
//   Equip.usable()  those that can attack now (no Shield change)   Equip.why(w)  why not
//   Equip.hands(d, w)  { both, off } or null    Equip.switchTo(set)   Equip.offhand()   Equip.bar()   Equip.panelHTML()
//   Equip.setWorn(lineId, on)   Equip.attune(lineId, on)   Equip.kindOf(line)
// =====================================================================
(function () {
  const Q = window.Equip = {};
  // SRD "Multiple Items of the Same Kind": one of each of these worn at a time
  const ONE = Q.ONE = { armor: 'suit of armor', head: 'item of headwear', cloak: 'cloak', feet: 'pair of footwear', hands: 'pair of gloves or gauntlets', bracers: 'pair of bracers' };
  const DON = { light: ['1 minute', '1 minute'], medium: ['5 minutes', '1 minute'], heavy: ['10 minutes', '5 minutes'] };   // SRD Armor table: don, doff
  const SETS = Q.SETS = [['melee', 'Melee'], ['ranged', 'Ranged']];
  const SET_NAME = { melee: 'Melee', ranged: 'Ranged' };
  const lc = s => String(s || '').toLowerCase().replace(/[’']/g, "'").trim();
  const same = (a, b) => a != null && b != null && String(a) === String(b);
  const who = () => ($('charName') && $('charName').value) || 'You';
  const defOf = line => { try { return window.FX && FX.itemDef ? FX.itemDef(line) : null; } catch (e) { return null; } };
  const magicOf = w => { try { const f = window.SRDEngine && SRDEngine.features; return f && f.weaponItem ? f.weaponItem({ inventory: S.inventory }, w) : null; } catch (e) { return null; } };
  const info = name => { try { const f = window.SRDEngine && SRDEngine.features; return f && f.weaponInfo ? f.weaponInfo(name) : null; } catch (e) { return null; } };
  const prop = (w, p) => { const wi = w && info(w.name); return !!wi && (wi.props || []).some(x => x === p || x.startsWith(p + ':')); };
  const twoHanded = w => prop(w, '2');
  const light = w => prop(w, 'L');
  const weaponRow = id => (S.weapons || []).find(w => same(w.id, id)) || null;
  const lineOf = id => (S.inventory || []).find(i => same(i.id, id)) || null;
  const isLineRef = r => typeof r === 'string' && r.startsWith('i:');
  const refW = r => (r == null || isLineRef(r) ? null : weaponRow(r));
  const refI = r => (isLineRef(r) ? lineOf(r.slice(2)) : null);
  const inCombat = () => !!(S.combat && S.combat.active);
  const B = () => window.Battle || null;
  const changed = () => { if (window.FX && FX.invalidate) FX.invalidate(); };

  // ---------- what an item is ----------
  const RE = {
    head: /\b(helm|helmet|hat|cap|circlet|headband|crown|diadem|goggles|mask|eyes of)\b/,
    cloak: /\b(cloak|cape|mantle)\b/,
    hands: /\b(gloves?|gauntlets?)\b/,
    bracers: /\b(bracers)\b/,
    belt: /\b(belt|girdle)\b/,
    feet: /\b(boots|slippers|sandals|shoes)\b/,
    neck: /\b(amulet|necklace|periapt|medallion|brooch|scarab|talisman|pendant)\b/,
    ring: /\bring\b(?! mail)/
  };
  // 'shield', 'armor', 'head', 'cloak', 'hands', 'bracers', 'feet', 'neck', 'ring', 'belt', 'robe' or null (carried, not worn)
  const kinds = new Map();   // by name: ensure() asks for every line on every redraw; emptied when a pack adds items
  let kindsOf = -1;
  const freshKinds = () => { const I = window.SRDEngine && SRDEngine.ITEMS, n = I ? Object.keys(I).length : 0; if (n !== kindsOf) { kinds.clear(); kindsOf = n; } };
  Q.kindOf = line => {
    if (!line) return null;
    const key = `${line.name}|${line.itemId || ''}`;
    if (!kinds.has(key)) { if (kinds.size > 2000) kinds.clear(); kinds.set(key, kindOf(line)); }
    return kinds.get(key);
  };
  function kindOf(line) {
    const n = lc(line.name), def = defOf(line), t = def && def.type;
    if (t === 'shield' || /\bshield\b/.test(n)) return 'shield';
    if (t === 'weapon' || t === 'potion' || t === 'scroll') return null;
    for (const k of ['head', 'cloak', 'hands', 'bracers', 'feet', 'neck', 'ring', 'belt']) if (RE[k].test(n) && !(k === 'ring' && t === 'armor')) return k;
    if (/\brobe\b/.test(n) && t !== 'armor') return 'robe';      // a garment, not armor (Robe of the Archmagi checks for armor itself)
    if (t === 'armor' || (window.Armor && Armor.LIST && Armor.LIST.some(a => a.re.test(n)))) return 'armor';
    return null;
 }
  // a carried line that is a weapon (bought, looted): it can go into a set, which gives it a weapon row
  Q.isWeaponLine = line => {
    if (!line) return false;
    const key = `w|${line.name}|${line.itemId || ''}`;
    if (!kinds.has(key)) { if (kinds.size > 2000) kinds.clear(); kinds.set(key, weaponLine(line)); }
    return kinds.get(key);
  };
  function weaponLine(line) {
    const def = defOf(line); if (def) return def.type === 'weapon';
    const g = window.Gear && Gear.find ? Gear.find(line.name) : null;
    return !!(g && g.kind === 'weapon');
  }

  // ---------- S.equip ----------
  function blank() { return { v: 1, active: 'melee', sets: { melee: { main: null, off: null }, ranged: { main: null, off: null } }, seenW: [], seenI: [] }; }
  // weapon rows and Inventory lines that are the same item: same name, or the same pack item
  function link() {
    const taken = new Set();
    S.weapons.forEach(w => { if (w.invId != null) { if (lineOf(w.invId)) taken.add(String(w.invId)); else delete w.invId; } });
    S.weapons.forEach(w => {
      if (w.invId != null) return;
      const l = S.inventory.find(i => !taken.has(String(i.id)) && (lc(i.name) === lc(w.name) || (w.itemId && i.itemId === w.itemId)));
      if (l) { w.invId = l.id; taken.add(String(l.id)); }
    });
  }
  const setOf = id => { const e = S.equip; if (!e) return null; for (const [k] of SETS) { const s = e.sets[k]; if (same(s.main, id) || same(s.off, id)) return k; } return null; };
  Q.setOf = setOf;
  const heldShield = k => { const s = S.equip && S.equip.sets[k]; return s ? refI(s.off) : null; };
  // a new weapon row: the empty main hand of its set, or the off hand next to another Light melee weapon; else the backpack
  function placeWeapon(e, w) {
    if (!w || /\bimprovised\b/i.test(w.name) || setOf(w.id)) return;
    const k = w.range === 'ranged' ? 'ranged' : 'melee', s = e.sets[k];
    const m = refW(s.main);
    // a bow or crossbow takes the ranged set from a Thrown melee weapon that stood in for one; that one goes to the off hand
    if (k === 'ranged' && m && m.range !== 'ranged' && !refI(s.off)) { s.main = null; if (same(s.off, m.id)) s.off = null; placeWeapon(e, w); offHand(e, m); return; }
    if (s.main == null) { if (twoHanded(w) && refI(s.off)) return; s.main = w.id; if (twoHanded(w)) s.off = null; return; }
    if (k === 'melee' && s.off == null && m && light(m) && light(w)) { s.off = w.id; return; }
    if (k === 'melee' && prop(w, 'T') && e.sets.ranged.main == null) e.sets.ranged.main = w.id;     // no bow yet: a Thrown weapon (Javelin) is the ranged set
  }
  // a one-handed melee weapon to the melee set's free off hand (beside a one-handed main weapon), else the backpack
  function offHand(e, w) {
    const s = e.sets.melee, m = refW(s.main);
    if (s.off == null && !twoHanded(w) && w.range !== 'ranged' && !(m && twoHanded(m)) && !(m && same(m.id, w.id))) s.off = w.id;
  }
  const carried = l => !!l && (parseInt(l.qty) || 0) > 0;
  // the worn line of a one-of-a-kind kind, other than 'but'
  const wornOf = (kind, but) => S.inventory.find(l => l !== but && carried(l) && l.worn === true && Q.kindOf(l) === kind) || null;
  Q.ensure = () => {
    if (typeof S === 'undefined') return null;
    freshKinds();
    if (!Array.isArray(S.inventory)) S.inventory = [];
    if (!Array.isArray(S.weapons)) S.weapons = [];
    S.inventory.forEach(i => { if (i && i.id == null) i.id = newId(); });
    let e = S.equip;
    const fresh = !e || typeof e !== 'object' || !e.sets;
    if (fresh) { e = S.equip = blank(); changed(); }      // the cached profile was made without the sets
    SETS.forEach(([k]) => { e.sets[k] = e.sets[k] || { main: null, off: null }; });
    if (!SET_NAME[e.active]) e.active = 'melee';
    delete e.slots;      // a save from the worn slots: line.worn already says what was in them
    link();
    // a magic weapon typed on the Weapons list alone ("Frost Brand Scimitar") gets its Inventory line, where it is attuned
    S.weapons.forEach(w => {
      if (w.invId != null || w.placeholder) return;
      const mi = magicOf(w); if (!mi || !mi.def.attune || mi.inv) return;
      const l = { id: newId(), name: w.name, qty: parseInt(w.qty) || 1, itemId: mi.def.id };
      S.inventory.push(l); w.invId = l.id;
    });
    // what is gone is forgotten
    SETS.forEach(([k]) => ['main', 'off'].forEach(h => { const r = e.sets[k][h]; if (r != null && !refW(r) && !refI(r)) e.sets[k][h] = null; }));
    const seenW = new Set((e.seenW || []).map(String)), seenI = new Set((e.seenI || []).map(String));
    if (fresh) {
      // an old save: the suit of armor it wears, its Shield, then its weapons and worn items in their order
      const suit = window.Armor && Armor.piece ? Armor.piece(S) : null;
      const armorLine = S.inventory.find(i => i.worn === true && Q.kindOf(i) === 'armor') || (suit ? S.inventory.find(i => i.name === suit.line) : null);
      S.inventory.forEach(l => { if (Q.kindOf(l) === 'armor') l.worn = !!armorLine && l === armorLine && lc(S.armor) !== 'none'; });
      S.weapons.forEach(w => { if (!seenW.has(String(w.id))) placeWeapon(e, w); });
      if (S.shield) {
        let sh = S.inventory.find(i => Q.kindOf(i) === 'shield' && (parseInt(i.qty) || 0) > 0);
        if (!sh) { sh = { id: newId(), name: 'Shield', qty: 1, worn: true }; S.inventory.push(sh); }
        const m = refW(e.sets.melee.main);
        if (!(m && twoHanded(m))) { if (refW(e.sets.melee.off)) e.sets.melee.off = null; e.sets.melee.off = 'i:' + sh.id; }
      }
      if (!e.sets.melee.main && !heldShield('melee') && e.sets.ranged.main) e.active = 'ranged';
    } else {
      S.weapons.forEach(w => { if (!seenW.has(String(w.id))) placeWeapon(e, w); });
    }
    // new lines: a weapon fills an empty main hand; a worn item a free slot (armor only when marked worn, as the character
    // creator does, since putting it on changes the AC); a Shield marked worn the off hand of the melee set
    S.inventory.forEach(l => {
      if (seenI.has(String(l.id)) || !((parseInt(l.qty) || 0) > 0)) return;
      const kind = Q.kindOf(l);
      if (kind === 'shield') {
        // the character holds a Shield (the creator's, or the Shield box) and has none in hand yet: this one
        if (!fresh && l.worn !== false && S.shield && !heldShield(e.active)) { const s = e.sets[e.active], m = refW(s.main); if (!(m && twoHanded(m)) && !refW(s.off)) s.off = 'i:' + l.id; }
        return;
      }
      // a suit of armor changes the AC, so only one marked worn (the character creator's) is put on by itself;
      // armor that is no suit (a robe, Mariner's Armor without a base) goes on when the slot is free
      if (kind === 'armor') { if (!fresh) l.worn = !wornOf('armor', l) && (l.worn === true || (l.worn !== false && !suitOf(l))); return; }
      if (kind) { l.worn = l.worn !== false && !(ONE[kind] && wornOf(kind, l)); return; }
      if (!fresh && Q.isWeaponLine(l) && !S.weapons.some(w => same(w.invId, l.id))) {
        const k = rowFor(l, true).range === 'ranged' ? 'ranged' : 'melee';
        if (e.sets[k].main == null) ready(l, k, 'main');
      }
    });
    // a Shield is worn while held; one of each one-of-a-kind item (the first worn stays on)
    const seen = {};
    S.inventory.forEach(l => {
      const kind = Q.kindOf(l); if (!kind) return;
      if (kind === 'shield') { const on = heldShield(e.active) === l; if (l.worn !== on) l.worn = on; return; }
      if (l.worn === undefined) l.worn = true;      // carried before worn was tracked: it worked, so it is worn
      if (ONE[kind] && l.worn === true && carried(l)) { if (seen[kind]) l.worn = false; else seen[kind] = true; }
    });
    e.seenW = S.weapons.map(w => w.id); e.seenI = S.inventory.map(i => i.id);
    return e;
  };

  // A weapon row for a carried weapon line (a pack item's row from js/features-ui.js, or the SRD weapon table's).
  function rowFor(line, dry) {
    const def = defOf(line);
    let row = def && window.FX && FX.weaponRowFor ? FX.weaponRowFor(def) : null;
    if (!row) {
      const wi = info(line.name) || { dice: '1d4', type: 'Bludgeoning', props: [], range: 'melee' };
      const fin = (wi.props || []).includes('F'), ranged = wi.range === 'ranged';
      const dm = typeof abilMod === 'function' ? abilMod('dex') : 0, sm = typeof abilMod === 'function' ? abilMod('str') : 0;
      row = { id: dry ? 0 : newId(), name: line.name, ability: ranged || (fin && dm > sm) ? 'dex' : 'str', dmgDice: wi.dice || '1d4', dmgType: wi.type || 'Bludgeoning', isProf: true, range: ranged ? 'ranged' : 'melee' };
    }
    row.name = line.name;
    return row;
  }
  // put a carried weapon line in a hand: it gets its weapon row (linked), once
  function ready(line, k, hand) {
    let w = S.weapons.find(x => same(x.invId, line.id));
    if (!w) { w = rowFor(line); w.invId = line.id; S.weapons = S.weapons.filter(x => !x.placeholder); S.weapons.push(w); if (S.equip) S.equip.seenW = (S.equip.seenW || []).concat([w.id]); }
    S.equip.sets[k][hand] = w.id;
    return w;
  }

  // the weapons in the two sets (and an improvised one, which is in hand when picked up), the set in hand first
  Q.wielded = () => {
    const e = Q.ensure(); if (!e) return S.weapons || [];
    const order = [e.active, e.active === 'melee' ? 'ranged' : 'melee'], ids = [];
    order.forEach(k => ['main', 'off'].forEach(h => { const w = refW(e.sets[k][h]); if (w && !ids.includes(String(w.id))) ids.push(String(w.id)); }));
    const list = ids.map(id => weaponRow(id)).filter(Boolean);
    S.weapons.forEach(w => { if (/\bimprovised\b/i.test(w.name) && !list.includes(w)) list.push(w); });
    return list;
  };
  // How a weapon is held, for the engine (d: the sheet data or a party member's): null when the save has no sets.
  Q.hands = (d, w) => {
    const e = d && d.equip; if (!e || !e.sets || !w) return null;
    const s = e.sets[e.active]; if (!s) return null;
    if (same(s.main, w.id)) return { both: s.off == null, off: false };
    if (same(s.off, w.id)) return { both: false, off: true };
    return null;
  };

  // ---------- switching sets ----------
  const shieldChange = k => !!heldShield(k) !== !!heldShield(S.equip.active);
  // why the switch can't happen now (null = it can)
  Q.switchWhy = k => {
    const e = Q.ensure(); if (!e || k === e.active || !inCombat()) return null;
    // at 0 HP or Incapacitated (Unconscious, Stunned...) a creature can't handle its weapons at all
    const down = typeof pcRestrictions === 'function' ? pcRestrictions().blocked.action : null;
    if (down) return `Can't switch to the ${SET_NAME[k]} set: ${down}`;
    if (!shieldChange(k)) return null;
    const what = heldShield(k) ? 'puts on your Shield' : 'takes off your Shield';
    const b = B(); if (!b || !b.costWhy) return null;
    const why = b.costWhy('action') || (typeof pcRestrictions === 'function' ? pcRestrictions().blocked.action : null);
    return why ? `Switching to the ${SET_NAME[k]} set ${what}, which takes the Utilize action: ${why}` : null;
  };
  Q.switchTo = (k, quiet) => {
    const e = Q.ensure(); if (!e || !SET_NAME[k] || k === e.active) return false;
    const why = Q.switchWhy(k); if (why) { logMsg(`🚫 ${why}.`); if (B() && B().render) B().render(); return false; }
    const cost = inCombat() && shieldChange(k);
    const had = !!heldShield(e.active), will = !!heldShield(k);
    e.active = k;
    if (cost && B() && B().spend) B().spend('action');
    if (had !== will) { if (window.FX && FX._setShield) FX._setShield(will); else S.shield = will; }
    Q.ensure(); changed();
    const s = e.sets[k], names = [refW(s.main), refW(s.off), refI(s.off)].filter(Boolean).map(x => x.name);
    if (!quiet || cost) logMsg(`🔁 ${who()} ${verbFor(who(), 'switches')} to the **${SET_NAME[k]}** set${names.length ? ` (${names.join(' and ')})` : ''}${cost ? ': the Shield change takes the Utilize action' : ''}.`);
    redraw(); return true;
  };
  // In a fight an attack can't switch sets when that puts on or takes off a Shield (the Utilize action: the set's button).
  // Why the weapon can't attack now for that, or ''.
  Q.why = w => {
    const e = Q.ensure(); if (!e || !w || !inCombat() || /\bimprovised\b/i.test(w.name)) return '';
    const k = setOf(w.id) || (w.range === 'ranged' ? 'ranged' : 'melee');
    if (k === e.active || !shieldChange(k)) return '';
    return `switching to the ${SET_NAME[k]} set ${heldShield(k) ? 'puts on' : 'takes off'} your Shield, which takes the Utilize action: use the ${SET_NAME[k]} set button first`;
  };
  // the weapons that can attack without that (for computer-run turns and Ready)
  Q.usable = () => Q.wielded().filter(w => !Q.why(w));
  Q.switchSet = () => Q.switchTo(S.equip && S.equip.active === 'melee' ? 'ranged' : 'melee');

  // ---------- the extra attack of two Light weapons ----------
  Q.bonusAttack = false; Q.nickAttack = false; Q.lastLight = null;
  function offInfo() {
    const e = Q.ensure(); if (!e) return null;
    const s = e.sets[e.active], m = refW(s.main), f = refW(s.off);
    // Dual Wielder (js/feats.js): after attacking with a Light weapon, the other may be any melee weapon without Two-Handed
    const dw = () => !!(window.Feats && Feats.has('Dual Wielder')) && (light(m) || light(f)) && [m, f].every(x => x.range !== 'ranged' && !twoHanded(x));
    if (!m || !f || !((light(m) && light(f)) || dw())) return null;
    const used = inCombat() && B() ? B().turn().lightUsed : Q.lastLight;
    const w = same(used, f.id) && !same(m.id, f.id) ? m : f;
    let why = null;
    const nick = nickOn(w);
    if (inCombat() && B()) {
      const t = B().turn(), r = typeof pcRestrictions === 'function' ? pcRestrictions().blocked : {};
      why = !B().myTurn() ? 'Not your turn' : t.lightUsed == null ? 'First attack with a Light weapon (the Attack action)' : t.lightExtra ? 'The extra Light-weapon attack was already made this turn'
        : nick ? r.action || null : t.bonus ? 'Bonus Action already used this turn' : r.bonus || null;
    }
    if (!why && typeof weaponsInHand === 'function' && weaponsInHand(w) <= 0) why = `No ${w.name} left in hand (thrown)`;
    return { w, why, nick };
  }
  // Nick: the mastery of the weapon that makes the extra attack (engine/features.js weaponProfile: picked at Sync)
  const nickOn = w => { try { const F = window.SRDEngine && SRDEngine.features; return !!(F && window.FX && FX.profile && F.weaponProfile(FX.profile(), w).mastery === 'Nick'); } catch (e) { return false; } };
  Q.offhand = () => {
    const x = offInfo(); if (!x) return null;
    if (x.why) { logMsg(`🚫 ${x.why}.`); if (B() && B().render) B().render(); return { blocked: x.why }; }
    const twf = twfOn();
    logMsg(`🗡️ ${who()}: the extra attack with the other ${light(x.w) ? 'Light weapon' : 'weapon'} (${x.w.name}, ${x.nick ? 'Nick: part of the Attack action' : 'Bonus Action'}${light(x.w) ? '' : ', Dual Wielder'})${twf ? ', Two-Weapon Fighting adds the ability modifier' : ': no ability modifier to its damage unless it is negative'}.`);
    Q.bonusAttack = true; Q.nickAttack = x.nick;
    try { return window.rollAttack(x.w.id); } finally { Q.bonusAttack = false; Q.nickAttack = false; if (!inCombat()) Q.lastLight = null; }   // js/battle.js spends the cost and marks turn.lightExtra
  };
  const twfOn = () => { try { return window.FX && FX.profile().of('twf').length > 0; } catch (e) { return false; } };

  // ---------- the action bar (js/battle.js items()) ----------
  Q.bar = () => {
    const e = Q.ensure(); if (!e) return [];
    const out = [];
    const x = offInfo();
    if (x) {
      const pv = window.FX && FX.attackPreview ? FX.attackPreview(x.w, typeof currentTarget === 'function' ? currentTarget() : null) : null;
      out.push({ uid: `oh:${x.w.id}`, cat: 'common', group: 'Weapons', cost: x.nick ? 'free' : 'bonus', icon: '🗡️', name: `Off-hand ${x.w.name}${x.nick ? ' (Nick)' : ''}`, sub: pv ? `${fmtMod(pv.toHit)} · ${String(pv.dmg).split(' ')[0].replace(twfOn() ? /$/ : /[+-]\d+$/, '')}` : '',
        why: x.why, run: 'Equip.offhand()', tip: `${light(x.w) ? 'Two Light weapons in hand' : 'Dual Wielder'}: after the Attack action with one, attack with the other ${x.nick ? 'as part of the Attack action (Nick mastery), once per turn' : 'as a Bonus Action'}. ${twfOn() ? 'Two-Weapon Fighting: add your ability modifier to its damage.' : 'Its damage gets no ability modifier unless it is negative.'}` });
    }
    const k = e.active === 'melee' ? 'ranged' : 'melee', s = e.sets[k], other = [refW(s.main), refW(s.off), refI(s.off)].filter(Boolean);
    if (other.length) {
      const cost = shieldChange(k) ? 'action' : 'free';
      out.push({ uid: 'eq:switch', cat: 'common', group: 'Weapons', cost, icon: k === 'ranged' ? '🏹' : '⚔️', name: `${SET_NAME[k]} set`, sub: other.map(o => o.name).join(' + '),
        why: Q.switchWhy(k), run: 'Equip.switchSet()', tip: `Switch to the ${SET_NAME[k]} set (${other.map(o => o.name).join(' and ')}). ${cost === 'action' ? 'It puts on or takes off a Shield, which takes the Utilize action.' : 'Free.'} Attacking with one of its weapons switches too.` });
    }
    return out;
  };
  // the Active box on the combat screen: both sets, the one in hand highlighted; a click switches
  Q.activeHTML = () => {
    const e = Q.ensure(); if (!e) return '';
    const chip = k => { const s = e.sets[k], names = [refW(s.main), refW(s.off), refI(s.off)].filter(Boolean).map(x => x.name);
      return `<button class="eq-set-chip ${e.active === k ? 'on' : ''}" ${e.active === k ? 'aria-pressed="true" disabled' : `onclick="Equip.switchTo('${k}')"`} title="${esc(`${SET_NAME[k]} set: ${names.join(', ') || 'empty'}${e.active === k ? ' (in hand)' : '. Click to switch to it.'}`)}">${k === 'ranged' ? '🏹' : '⚔️'} ${esc(names.join(' + ') || 'empty')}</button>`; };
    return `<div class="eq-sets">${chip('melee')}${chip('ranged')}</div>`;
  };

  // ---------- the weapon sets (the Character tab's Weapons panel) ----------
  const optList = (cur, list, empty) => `<option value="">${empty}</option>` + list.map(([v, l]) => `<option value="${esc(String(v))}" ${same(v, cur) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  function summary(w) {
    try { const p = FX.attackPreview(w, null); return `${fmtMod(p.toHit)} to hit · ${p.dmg}`; } catch (e) { return `${w.dmgDice} ${w.dmgType}`; }
  }
  // what can go in a hand: weapon rows, carried weapon lines without a row yet (as 'n:<line id>'), and Shields (off hand)
  function handChoices(k, hand) {
    const e = S.equip, s = e.sets[k], m = refW(s.main), out = [];
    S.weapons.forEach(w => {
      if (/\bimprovised\b/i.test(w.name)) return;
      if (hand === 'off' && twoHanded(w)) return;
      const elsewhere = setOf(w.id) && !same(s[hand], w.id) && !(same(s.main, w.id) || same(s.off, w.id));
      if (hand === 'off' && m && same(m.id, w.id) && !((parseInt(w.qty) || 1) > 1)) return;
      out.push([w.id, `${w.name}${elsewhere ? ` (from the ${SET_NAME[setOf(w.id)]} set)` : ''}`]);
    });
    S.inventory.forEach(l => {
      if (!((parseInt(l.qty) || 0) > 0)) return;
      if (Q.isWeaponLine(l) && !S.weapons.some(w => same(w.invId, l.id))) { if (!(hand === 'off' && twoHanded({ name: l.name }))) out.push(['n:' + l.id, l.name]); }
      else if (hand === 'off' && Q.kindOf(l) === 'shield') out.push(['i:' + l.id, l.name]);
    });
    return out;
  }
  // an empty set shows one "Add ranged set" button instead of two empty menus, until that button is pressed (this visit only)
  const openSets = {};
  Q.openSet = k => { openSets[k] = 1; redraw(); const sel = document.querySelector(`#equipPanel select[data-hand="${k}:main"]`); if (sel) sel.focus(); };
  Q.panelHTML = () => {
    const e = Q.ensure(); if (!e) return '';
    const fight = inCombat();
    const setBox = ([k, label]) => {
      const s = e.sets[k], m = refW(s.main), f = refW(s.off), sh = refI(s.off), on = e.active === k;
      if (!on && !s.main && !s.off && !openSets[k]) return `<button class="eq-add" data-set="${k}" onclick="Equip.openSet('${k}')">Add ${label.toLowerCase()} set</button>`;
      const mainWhy = m && twoHanded(m) ? 'Two-Handed: it fills both hands' : '';
      return `<div class="eq-set ${on ? 'on' : ''}" data-set="${k}">
        <div class="eq-set-head"><strong>${k === 'ranged' ? '🏹' : '⚔️'} ${label} set</strong>${on ? '<span class="chip chip-good">in hand</span>' : `<button class="mini-btn" onclick="Equip.switchTo('${k}')" ${Q.switchWhy(k) ? `disabled title="${esc(Q.switchWhy(k))}"` : `title="${shieldChange(k) && fight ? 'Puts on or takes off a Shield: takes the Utilize action' : 'Free'}"`}>Use this set</button>`}</div>
        <label class="eq-slot"><span>Main hand</span><select data-hand="${k}:main" onchange="Equip.hold('${k}', 'main', this.value)">${optList(s.main, handChoices(k, 'main'), '— empty —')}</select></label>
        ${m ? `<div class="tiny muted eq-sum">${esc(summary(m))}${mainWhy ? ` · ${mainWhy}` : ''}</div>` : ''}
        <label class="eq-slot"><span>Off hand</span><select data-hand="${k}:off" onchange="Equip.hold('${k}', 'off', this.value)" ${m && twoHanded(m) ? 'disabled title="The main-hand weapon is Two-Handed"' : ''}>${optList(s.off, handChoices(k, 'off'), m && twoHanded(m) ? '— (both hands) —' : '— empty —')}</select></label>
        ${f ? `<div class="tiny muted eq-sum">${esc(summary(f))}${m && light(m) && light(f) ? ' · two Light weapons: extra attack as a Bonus Action' : ''}</div>` : sh ? `<div class="tiny muted eq-sum">🛡️ +2 AC while this set is in hand</div>` : ''}
      </div>`;
    };
    return `<div class="section-label">Weapon sets <span class="muted">(only these are on the action bar; the rest wait in the Inventory)</span></div>
      <div class="eq-setgrid">${SETS.map(setBox).join('')}</div>`;
  };

  // ---------- changes from the panel ----------
  const ARMOR_AC = { 'Padded Armor': [11, 9], 'Leather Armor': [11, 9], 'Studded Leather Armor': [12, 9], 'Hide Armor': [12, 2], 'Chain Shirt': [13, 2], 'Scale Mail': [14, 2], 'Breastplate': [14, 2], 'Half Plate Armor': [15, 2], 'Ring Mail': [14, 0], 'Chain Mail': [16, 0], 'Splint Armor': [17, 0], 'Plate Armor': [18, 0] };
  const suitOf = line => { if (!line || !window.Armor || !Armor.LIST) return null; const n = lc(line.name); return Armor.LIST.find(a => a.re.test(n)) || null; };
  // the AC of a suit (no magic: a +N suit's bonus is applied by the effects system while it is worn)
  const suitAC = line => { const a = suitOf(line), dex = typeof abilMod === 'function' ? abilMod('dex') : 0; if (!a || !ARMOR_AC[a.name]) return 10 + dex; const [b, cap] = ARMOR_AC[a.name]; return b + Math.min(dex, cap); };
  // The AC box holds the total AC, so it follows the character's own Dexterity (an Ability Score Improvement, an item that
  // sets the score): light armor and no armor add all of the modifier, medium armor up to +2, heavy armor none.
  // S.fx.acDex = { m, ac }: the modifier and the box as last seen. A box changed by hand or by other code is taken as it is.
  // A save from before this (no S.fx.acDex) whose box holds the worn suit's AC for a lower Dexterity is put right once.
  Q.acFollowDex = () => {
    const el = $('charAC'); if (!el || typeof scoreMod !== 'function') return;
    const fx = S.fx || (S.fx = {}), was = fx.acDex, m = scoreMod(abilScore('dex')), box = parseInt(el.value) || 10;
    const pc = window.Armor ? Armor.piece(S) : null, suit = pc && ARMOR_AC[pc.name];
    const cap = suit ? suit[1] : S.armor === 'medium' ? 2 : S.armor === 'heavy' ? 0 : 9, part = x => (cap ? Math.min(x, cap) : 0);   // heavy armor: no Dexterity at all, not even a penalty
    let ac = box;
    if (was && was.ac === box && was.m !== m && (pc || box !== 10)) ac = box + part(m) - part(was.m);   // no armor and still 10: the box was never filled in (Sync fills in Unarmored Defense then, js/character.js)
    else if (!was && suit && !fx.sidekick) { const d = box - suit[0] - (S.shield ? 2 : 0); if (d >= -5 && d < part(m)) ac = box + part(m) - d; }   // not a sidekick: its AC is its stat block's
    const whose = typeof partySize === 'function' && partySize() > 1 ? `${($('charName') || {}).value || 'Unnamed'}: ` : '';   // in a party: whose AC
    if (ac !== box) { el.value = ac; logMsg(`🛡️ ${whose}AC ${box} → **${ac}**: Dexterity ${fmtMod(m)}${pc ? ` in ${pc.line}` : ''}.`); }
    fx.acDex = { m, ac };
  };
  // put a worn item on or take it off (a one-of-a-kind item replaces the one worn); armor not in a fight
  Q.setWorn = (id, on) => {
    const e = Q.ensure(), line = lineOf(id), kind = Q.kindOf(line); on = !!on;
    if (!e || !line || !kind || kind === 'shield') return false;
    if (!!line.worn === on) return true;
    const other = on && ONE[kind] ? wornOf(kind, line) : null;
    if (kind === 'armor' && inCombat()) { logMsg(`🚫 ${who()} can't change armor during a fight: it takes minutes to put on or take off.`); redraw(); return false; }
    if (inCombat()) {       // another worn item: the Utilize action
      const b = B(), why = b && b.costWhy ? b.costWhy('action') : null;
      if (why) { logMsg(`🚫 Putting on or taking off the ${line.name} takes the Utilize action: ${why}.`); redraw(); return false; }
      if (b && b.spend) b.spend('action');
    }
    if (other) other.worn = false;
    line.worn = on;
    if (kind === 'armor') {
      // the AC box holds the total AC: it changes by the difference between the suits (no suit: 10 + DEX)
      const before = on ? other : line, now = on ? line : null;
      const el = $('charAC'), was = before ? suitAC(before) : 10 + abilMod('dex'), is = now ? suitAC(now) : 10 + abilMod('dex');
      if (el && was !== is) el.value = (parseInt(el.value) || 10) + is - was;
      const a = suitOf(now); S.armor = now ? (a ? a.cat : S.armor) : 'none';
      const t = DON[(suitOf(line) || {}).cat] || null;
      logMsg(on ? `🛡️ ${who()} ${verbFor(who(), 'puts')} on the **${line.name}**${other ? ` (taking off the ${other.name})` : ''}${t ? `, ${t[0]} out of a fight` : ''}: AC ${el ? el.value : '?'}.`
        : `🛡️ ${who()} ${verbFor(who(), 'takes')} off the **${line.name}**${t ? `, ${t[1]}` : ''}: AC ${el ? el.value : '?'}.`);
    } else logMsg(on ? `🧥 ${who()} ${verbFor(who(), 'puts')} on the **${line.name}**${other ? ` (taking off the ${other.name}: one ${ONE[kind]} at a time)` : ''}.` : `🧥 ${who()} ${verbFor(who(), 'takes')} off the **${line.name}**.`);
    Q.ensure(); changed(); after(); return true;
  };
  // Attunement (SRD): ask for it now, it happens at the end of the next Short Rest spent focused on that one item
  const attMax = () => (window.FX && FX.attuneMax ? FX.attuneMax() : 3);
  const sameItem = (a, b) => (a.itemId && a.itemId === b.itemId) || lc(a.name) === lc(b.name);
  Q.attune = (id, on) => {
    const line = lineOf(id); on = !!on; if (!line) return false;
    const def = defOf(line); if (!def || !def.attune) return false;
    const no = m => { logMsg(`🚫 ${m}`); redraw(); return false; };
    if (on === !!line.attuned) { if (line.attunePending) { delete line.attunePending; logMsg(`✨ ${who()} ${verbFor(who(), 'keeps')} things as they are with the **${line.name}**.`); after(); } return true; }
    if (on) {
      const n = S.inventory.filter(i => i !== line && (i.attuned || i.attunePending === 'on')).length;
      if (n >= attMax()) return no(`${who()} can be attuned to at most ${attMax()} magic items: end Attunement to another one first.`);
      if (S.inventory.some(i => i !== line && i.attuned && sameItem(i, line))) return no(`${who()} can't attune to two copies of the ${def.name}.`);
    }
    S.inventory.forEach(i => { if (i.attunePending) delete i.attunePending; });     // one item per Short Rest
    line.attunePending = on ? 'on' : 'off';
    logMsg(on ? `✨ ${who()} will attune to the **${line.name}** over the next Short Rest (focused on that item alone).`
      : `💤 ${who()} will end Attunement to the **${line.name}** over the next Short Rest.`);
    after(); return true;
  };
  // the end of a Short Rest: the item it was focused on
  Q.restAttune = () => {
    const line = (S.inventory || []).find(i => i.attunePending); if (!line) return;
    const on = line.attunePending === 'on'; delete line.attunePending;
    if (on && S.inventory.filter(i => i !== line && i.attuned).length >= attMax()) { logMsg(`🚫 ${who()} ${verbFor(who(), 'is')} already attuned to ${attMax()} items: no Attunement to the ${line.name}.`); return; }
    if (typeof setItemAttuned === 'function') setItemAttuned(line.id, on); else line.attuned = on;
  };

  // v: a weapon row id, 'n:<line id>' (a carried weapon without a row), 'i:<line id>' (a Shield) or '' (empty)
  Q.hold = (k, hand, v) => {
    const e = Q.ensure(); if (!e || !SET_NAME[k] || !['main', 'off'].includes(hand)) return false;
    const s = e.sets[k], heldBefore = !!heldShield(e.active);
    let ref = null;
    if (v && String(v).startsWith('n:')) { const l = lineOf(String(v).slice(2)); if (!l) return false; ref = ready(l, k, hand).id; }
    else if (v && String(v).startsWith('i:')) { if (hand !== 'off' || Q.kindOf(refI(v)) !== 'shield') return false; ref = v; }
    else if (v) { const w = weaponRow(v); if (!w) return false; ref = w.id; }
    // a shield change in the set in hand is a switch: the Utilize action in a fight
    if (k === e.active && inCombat() && (!!(ref && isLineRef(ref)) !== heldBefore)) {
      const b = B(), why = b && b.costWhy ? b.costWhy('action') : null;
      if (why) { logMsg(`🚫 Putting on or taking off a Shield takes the Utilize action: ${why}.`); redraw(); return false; }
      if (b && b.spend) b.spend('action');
    }
    if (ref != null && !isLineRef(ref)) {
      // a weapon leaves the hand it was in (in either set), unless a second one of it is carried
      const w = weaponRow(ref), many = (parseInt(w.qty) || 1) > 1;
      SETS.forEach(([j]) => ['main', 'off'].forEach(h => { if ((j !== k || h !== hand) && same(e.sets[j][h], ref) && !(many && j === k)) e.sets[j][h] = null; }));
      if (hand === 'main' && twoHanded(w)) s.off = null;
    } else if (ref != null) SETS.forEach(([j]) => { if (j !== k && same(e.sets[j].off, ref)) e.sets[j].off = null; });
    s[hand] = ref;
    const heldNow = !!heldShield(e.active);
    if (heldNow !== heldBefore) { if (window.FX && FX._setShield) FX._setShield(heldNow); else S.shield = heldNow; }
    Q.ensure(); changed(); after(); return true;
  };
  function redraw() {
    const pn = $('equipPanel'); if (pn) pn._html = null;   // a refused change: the select shows the pick, so redraw it
    if (typeof renderInventory === 'function') { try { renderInventory(); } catch (e) { console.error(e); } }
    if (typeof renderPlay === 'function') { try { renderPlay(); } catch (e) {} }
    if (B() && B().render) { try { B().render(); } catch (e) {} }
  }
  function after() { redraw(); if (typeof saveData === 'function') saveData(); }
  Q.redraw = redraw;

  // ---------- one item: a weapon row and its line go together ----------
  Q.dropLine = id => { const before = S.weapons.length; S.weapons = S.weapons.filter(w => !same(w.invId, id)); if (S.weapons.length === before) return; Q.ensure(); if (typeof renderWeapons === 'function') renderWeapons(); };   // ensure() empties a hand that held it

  // ---------- hooks into the sheet ----------
  // Attacking with the other set's weapon switches to it; a weapon in the backpack can't attack.
  wrap('rollAttack', function (o, a) {
    const e = Q.ensure(), w = e ? S.weapons.find(x => same(x.id, a[0])) : null;
    if (!e || !w || Q.bonusAttack || /\bimprovised\b/i.test(w.name)) return o.apply(this, a);
    if (inCombat() && typeof pcRestrictions === 'function' && pcRestrictions().blocked.action) return o.apply(this, a);   // at 0 HP / Incapacitated: no drawing or switching, the attack says why it can't
    const sw = Q.why(w); if (sw) { logMsg(`🚫 ${who()} can't attack with the ${w.name} now: ${sw}.`); if (B() && B().render) B().render(); return { blocked: sw }; }
    let k = setOf(w.id);
    if (!k) { const why = draw(w); if (why) { logMsg(`🚫 ${who()} can't attack with the ${w.name}: ${why}.`); if (B() && B().render) B().render(); return { blocked: why }; } k = setOf(w.id); }
    if (k !== e.active && !Q.switchTo(k, true)) return { blocked: Q.switchWhy(k) || 'switch' };
    const t = inCombat() && B() ? B().turn() : null, mark = t ? `${t.action}|${t.attacks}` : '';
    const res = o.apply(this, a);
    if (light(w) && !(res && res.blocked)) { if (t) { const t2 = B().turn(); if (`${t2.action}|${t2.attacks}` !== mark) t2.lightUsed = w.id; } else Q.lastLight = w.id; }
    return res;
  });
  // An attack with a weapon from the backpack draws it (equipping one weapon is part of an attack): it takes the main hand of
  // its set, and the weapon there goes to the backpack. Returns why it can't, or ''.
  function draw(w) {
    const e = S.equip, k = w.range === 'ranged' ? 'ranged' : 'melee', s = e.sets[k];
    if (twoHanded(w) && refI(s.off)) return `it needs both hands, and the ${SET_NAME[k]} set holds a Shield`;
    const was = refW(s.main);
    s.main = w.id; if (twoHanded(w) && refW(s.off)) s.off = null;
    if (same(s.off, w.id) && !((parseInt(w.qty) || 1) > 1)) s.off = null;
    logMsg(`🗡️ ${who()} ${verbFor(who(), 'draws')} the **${w.name}**${was ? ` and ${verbFor(who(), 'stows')} the ${was.name}` : ''} (${SET_NAME[k]} set).`);
    changed(); return '';
  }
  // the end of a Short Rest completes an Attunement asked for (js/character.js takeShortRest resolves when it is done)
  wrap('takeShortRest', function (o, a) { const r = o.apply(this, a); return r && r.then ? r.then(v => { Q.restAttune(); return v; }) : r; });
  // Character tab: removing a weapon removes the item; the Shield box puts the Shield in the hand of the set in use
  wrap('removeWeapon', function (o, a) {
    const w = weaponRow(a[0]), l = w && w.invId != null ? lineOf(w.invId) : null;
    if (l) S.inventory = S.inventory.filter(i => i !== l);
    return o.apply(this, a);
  });
  if (window.FX && FX.setShield) {
    const set0 = FX.setShield; FX._setShield = set0;
    FX.setShield = function (v) {
      const e = Q.ensure(); v = !!v;
      if (!e || v === !!S.shield) return set0.call(this, v);
      const s = e.sets[e.active], m = refW(s.main);
      if (v) {
        if (m && twoHanded(m)) { logMsg(`🚫 The ${m.name} needs both hands: no Shield with it. Switch weapon sets first.`); if (typeof refreshSheet === 'function') refreshSheet(); return; }
        let sh = S.inventory.find(i => Q.kindOf(i) === 'shield' && (parseInt(i.qty) || 0) > 0 && !SETS.some(([j]) => same(e.sets[j].off, 'i:' + i.id)));
        sh = sh || S.inventory.find(i => Q.kindOf(i) === 'shield' && (parseInt(i.qty) || 0) > 0);
        if (!sh) { sh = { id: newId(), name: 'Shield', qty: 1 }; S.inventory.push(sh); }
        SETS.forEach(([j]) => { if (j !== e.active && same(e.sets[j].off, 'i:' + sh.id)) e.sets[j].off = null; });
        s.off = 'i:' + sh.id;
      } else if (refI(s.off)) s.off = null;
      const r = set0.call(this, v); Q.ensure(); redraw(); return r;
    };
  }
  // Selling a weapon sells the item: its row goes too
  if (window.Gear && Gear.sell) {
    const sell0 = Gear.sell;
    Gear.sell = function (id, n) { const rows = S.weapons.filter(w => same(w.invId, id)); const r = sell0.apply(this, arguments); if (r && !lineOf(id)) { rows.forEach(w => { w.invId = id; }); Q.dropLine(id); } return r; };   // sell0's redraw already unlinked the rows
  }
  // the extra Light-weapon attack: no ability modifier to damage unless negative (Two-Weapon Fighting adds it)
  if (window.FX && FX.rollAttack && FX.attackWith) {
    const r0 = FX.rollAttack;
    FX.rollAttack = function (id) {
      if (!Q.bonusAttack) return r0.apply(this, arguments);
      const w = S.weapons.find(x => same(x.id, id)); if (!w) return;
      return FX.attackWith(w, twfOn() ? {} : { noMod: true });
    };
  }
})();
