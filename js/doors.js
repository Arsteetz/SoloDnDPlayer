// =====================================================================
// DOORS, LOCKS AND BREAKING OBJECTS (gap analysis nice-to-have; DMG 2024 chapter 3 "Doors", PHB 2024 glossary
// "Breaking Objects").
// On the grid map: ⚙️ Set up → 🧱 Paint terrain → 🚪 Door, then click a grid line to put a closed wooden door
// there (click it again to take it away). A closed door is a wall line (js/terrain.js): it blocks movement and sight
// and gives cover. An open one doesn't. Monsters don't open doors; you open them by hand for them.
// The 🚪 Doors button among a character's buttons lists the doors next to the character on screen:
//   Open / Close     the turn's free object interaction. A locked door, or one barred, won't open.
//   Pick the lock    needs Thieves' Tools in the Inventory: a Dexterity (Sleight of Hand) check against the lock's DC
//                    (Inferior 10, Good 15, Superior 20). Proficiency with the tools or the skill adds the Proficiency
//                    Bonus, and proficiency with both gives Advantage. A Simple lock takes an action, a Complex one
//                    1 minute, so not in a fight.
//   Lift the bar     from the barred side only: the Utilize action.
//   Force it open    a locked or barred door: the Utilize action and a Strength (Athletics) check. The DC is glass 10,
//                    wood 15, stone 20 or metal 25, +5 for a bigger door. The lock or bar breaks.
//   Attack it        with a weapon from the Weapons list (one of the Attack action's attacks) against the door's AC
//                    (glass 13, wood 15, stone 17, metal 19). Its Hit Points are 4, 18, 40 or 72, doubled or tripled
//                    for a bigger door. At 0 it is destroyed and the doorway is open. Poison and Psychic damage
//                    do nothing.
//   Search           secret doors in the wall next to you: the Search action and a Wisdom (Perception) check against
//                    each door's DC (barely hidden 10, standard 15, well hidden 20). Until it is found, a secret door
//                    is a plain wall line, and nobody can open it.
//   Door settings    material, size, lock (DC and complexity), barred side, secret DC (you are the DM).
// Off the map, "A door or object in front of you" works the same with one you describe: a door from the Doors table,
// or any object from the Object Armor Class table (substance) and the Object Hit Points table (size, fragile or
// resilient; the average). Huge and Gargantuan objects are counted in Large sections.
// Kept with the map (st.doors, by grid line "x,y,v|h") and with the party (P.doorObj).
//   Doors.DOOR, Doors.SUBSTANCE, Doors.SIZE, Doors.list(), Doors.near(id), Doors.paint(edge), Doors.set(key, props),
//   Doors.openDoor(key), Doors.closeDoor(key), Doors.pick(key), Doors.lift(key), Doors.force(key),
//   Doors.attack(key, weaponId), Doors.search(), Doors.object(props), Doors.open()
// =====================================================================
(function () {
  if (typeof P === 'undefined') return;
  const D = window.Doors = {};
  const who = () => ($('charName') && $('charName').value) || 'You';
  D.DOOR = { glass: { name: 'Glass door', ac: 13, hp: 4, dc: 10 }, wood: { name: 'Wooden door', ac: 15, hp: 18, dc: 15 }, stone: { name: 'Stone door', ac: 17, hp: 40, dc: 20 }, metal: { name: 'Metal door', ac: 19, hp: 72, dc: 25 } };
  D.SUBSTANCE = { cloth: ['Cloth, paper, rope', 11], glass: ['Crystal, glass, ice', 13], wood: ['Wood', 15], stone: ['Stone', 17], metal: ['Iron, steel', 19], mithral: ['Mithral', 21], adamantine: ['Adamantine', 23] };
  D.SIZE = { tiny: ['Tiny (bottle, lock)', 2, 5], small: ['Small (chest, lute)', 3, 10], medium: ['Medium (barrel, chandelier)', 4, 18], large: ['Large (cart, dining table)', 5, 27] };
  const LOCK = { 0: 'no lock', 10: 'Inferior lock (DC 10)', 15: 'Good lock (DC 15)', 20: 'Superior lock (DC 20)' };
  const SECRET = { 0: 'not secret', 10: 'barely hidden (DC 10)', 15: 'standard (DC 15)', 20: 'well hidden (DC 20)' };
  const BIG = ['', 'bigger (HP ×2, DC +5)', 'much bigger (HP ×3, DC +5)'];

  // ---------- where doors are ----------
  const M = () => window.BattleMap;
  const st = () => (M() && M().state ? M().state() : null);
  const doors = () => { const s = st(); return s ? (s.doors || (s.doors = {})) : {}; };
  const edgeOn = k => { const s = st(); return !!(s && s.edges && s.edges[k]); };
  const parse = k => { const [x, y, o] = String(k).split(','); return { x: +x, y: +y, o }; };
  const isObj = k => k === 'obj';
  const rec = k => isObj(k) ? P.doorObj || null : doors()[k] || null;
  const stats = d => {
    if (!d) return null;
    if (d.kind === 'object') { const sz = D.SIZE[d.size] || D.SIZE.medium; return { ac: (D.SUBSTANCE[d.mat] || D.SUBSTANCE.wood)[1], max: d.fragile ? sz[1] : sz[2], dc: 0 }; }
    const t = D.DOOR[d.mat] || D.DOOR.wood, big = Math.max(0, Math.min(2, parseInt(d.big) || 0));
    return { ac: t.ac, max: t.hp * (big + 1), dc: t.dc + (big ? 5 : 0) };
  };
  D.stats = k => stats(rec(k));
  const hpOf = d => (d.hp === undefined || d.hp === null ? stats(d).max : d.hp);
  const nameOf = (k, d) => isObj(k) ? (d.kind === 'object' ? (d.name || 'the object') : `the ${(D.DOOR[d.mat] || D.DOOR.wood).name.toLowerCase()}`) : `the ${(D.DOOR[d.mat] || D.DOOR.wood).name.toLowerCase()}`;
  const save = () => { try { if (M() && M()._) { M()._.save(); M()._.rebuild(); } } catch (e) {} if (typeof saveData === 'function') saveData(); if (window.Battle && Battle.render) Battle.render(); else if (M() && M().update) M().update(); };
  const setWall = (k, on) => { const e = parse(k); if (window.Terrain && Terrain.setEdge) Terrain.setEdge(e.x, e.y, e.o, on); };
  D.list = () => Object.entries(doors()).map(([key, door]) => ({ key, door }));
  // The doors whose grid line borders a square of the creature's token: { key, door, side } (side 'a': west/north of the line).
  D.near = id => {
    const s = st(); if (!s) return [];
    const k = String(id === undefined ? P.activeId : id), t = s.tokens && s.tokens[k]; if (!t) return [];
    const n = M()._ && M()._.sizeOf ? M()._.sizeOf(k) : 1, out = [];
    Object.entries(s.doors || {}).forEach(([key, door]) => {
      const e = parse(key);
      if (e.o === 'v' && e.y >= t.y && e.y < t.y + n && (e.x === t.x || e.x === t.x + n)) out.push({ key, door, side: e.x === t.x ? 'b' : 'a' });
      if (e.o === 'h' && e.x >= t.x && e.x < t.x + n && (e.y === t.y || e.y === t.y + n)) out.push({ key, door, side: e.y === t.y ? 'b' : 'a' });
    });
    return out;
  };
  const sideOf = k => { const n = D.near().find(x => x.key === k); return n ? n.side : null; };
  const hidden = d => d.secret > 0 && !d.found;

  // ---------- painting (⚙️ Set up → 🚪 Door) ----------
  let painted = false;
  D.paint = e => {
    const s = st(); if (!s || painted) return false;
    if (e.x < 0 || e.y < 0 || (e.o === 'h' ? e.x >= s.cols || e.y > s.rows : e.x > s.cols || e.y >= s.rows)) return false;
    painted = true;
    const k = `${e.x},${e.y},${e.o}`;
    if (doors()[k]) { delete doors()[k]; setWall(k, false); return true; }
    doors()[k] = { mat: 'wood', open: false }; setWall(k, true); return true;
  };
  // A door's wall line taken away by the eraser or the wall-line brush, or a wall drawn over an open door: the door goes.
  D.reconcile = () => {
    const ds = st() && st().doors; if (!ds) return false; let ch = false;
    Object.entries(ds).forEach(([k, d]) => { const w = edgeOn(k); if ((!d.open && !w) || (d.open && w)) { delete ds[k]; ch = true; } });
    return ch;
  };

  // ---------- turns ----------
  const inFight = () => S.combat && S.combat.active && window.Battle;
  const myTurn = () => String((S.combat.order[S.combat.turn] || {}).id) === String(P.activeId);
  const condWhy = kind => { if (typeof pcRestrictions !== 'function' || typeof blockReason !== 'function') return ''; return blockReason(pcRestrictions(), [kind]) || ''; };
  const actionWhy = () => { const c = condWhy('action'); if (c) return c; if (!inFight()) return ''; if (!myTurn()) return 'it is not your turn'; const t = Battle.turn(); return t.action && !(t.extraActions > 0) ? 'no action left this turn' : ''; };
  const spendAction = () => { if (!inFight()) return; const t = Battle.turn(); if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; };
  const attackWhy = () => { const c = condWhy('action'); if (c) return c; if (!inFight()) return ''; if (!myTurn()) return 'it is not your turn'; const t = Battle.turn(); return t.action && !(t.attacks > 0) && !(t.extraActions > 0) ? 'no attack left this turn' : ''; };
  const spendAttack = () => { if (!inFight()) return; const t = Battle.turn(); if (t.action && t.attacks > 0) { t.attacks--; return; } spendAction(); t.attacks = Math.max(0, (window.FX && FX.attacksPerAction ? FX.attacksPerAction() : 1) - 1); };
  const reach = k => {
    if (isObj(k)) { if (!P.doorObj) return 'describe the door or object first'; return ''; }
    const d = rec(k); if (!d) return 'there is no door there';
    if (!sideOf(k)) return `${who()} ${verbFor(who(), 'is')} not next to that door`;
    if (hidden(d)) return 'no door has been found there';
    return '';
  };

  // ---------- opening ----------
  const opened = (k, d, how) => {
    d.open = true; if (!isObj(k)) setWall(k, false);
    logMsg(`🚪 ${who()} ${verbFor(who(), how)} ${nameOf(k, d)}: it is open.`); save();
  };
  D.openDoor = k => {
    const d = rec(k), no = reach(k) || (d.kind === 'object' ? 'that is not a door' : '') || condWhy('action');
    if (no) { logMsg(`🚫 ${who()} can't open it: ${no}.`); return false; }
    if (d.open) { logMsg(`🚪 ${nameOf(k, d)} is already open.`); return true; }
    if (d.lock > 0) { logMsg(`🔒 ${cap(nameOf(k, d))} is locked (${LOCK[d.lock] || 'DC ' + d.lock}). Pick the lock, force it open, or break it.`); return false; }
    if (d.bar) { const side = isObj(k) ? (d.bar === 'here' ? 'here' : 'there') : sideOf(k) === d.bar ? 'here' : 'there'; logMsg(side === 'here' ? `🪵 ${cap(nameOf(k, d))} is barred on ${whose(who())} side: lift the bar first (the Utilize action).` : `🪵 ${cap(nameOf(k, d))} is barred from the other side. Force it open or break it.`); return false; }
    opened(k, d, `opens${inFight() ? ' (the turn\'s free object interaction)' : ''}`); return true;
  };
  D.closeDoor = k => {
    const d = rec(k), no = reach(k);
    if (no) { logMsg(`🚫 ${who()} can't close it: ${no}.`); return false; }
    if (d.broken) { logMsg(`🚫 ${cap(nameOf(k, d))} is destroyed: there is nothing to close.`); return false; }
    if (!d.open) return true;
    d.open = false; if (!isObj(k)) setWall(k, true);
    logMsg(`🚪 ${who()} ${verbFor(who(), 'closes')} ${nameOf(k, d)}.`); save(); return true;
  };
  // Dexterity (Sleight of Hand) with Thieves' Tools: the tools or the skill add the Proficiency Bonus; both give Advantage.
  function lockCheck(dc) {
    const tool = !!(window.Tools && Tools.isProf && Tools.isProf("Thieves' Tools")), skill = !!(S.skills && S.skills.sleight);
    let bonus; if (skill) bonus = skillTotal('sleight').total; else bonus = abilMod('dex') + (tool ? profBonus() : (typeof hasJack === 'function' && hasJack() ? Math.floor(profBonus() / 2) : 0));
    const reasons = advSources('check_dex'); if (window.FX) FX.advExtra('skill_sleight').forEach(x => { if (!reasons.includes(x)) reasons.push(x); });
    if (tool && skill) reasons.push("proficient with Thieves' Tools and Sleight of Hand");
    const dis = window.FX ? FX.disFor('skill_sleight') : [];
    const r = d20Test('check', 'dex', { adv: reasons.length > 0, reasons, dis: dis.length ? dis.join(', ') : false });
    const ex = r.extra && r.extra.total ? r.extra : null; let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
    const fx = window.FX && !r.autoFail ? FX.adjustD20('check', r, total, { ability: 'dex', proficient: tool || skill, dc }) : null;
    if (fx) { total = fx.total; r.notes.push(fx.note); }
    const ok = !r.autoFail && total >= dc;
    logMsg(`🎲 **${who()}: Dexterity (Sleight of Hand) with Thieves' Tools**: ${r.autoFail ? '**automatic failure**' : `d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**`} vs DC ${dc}: **${ok ? 'success' : 'failure'}**.${tool || skill ? '' : ' (not proficient)'}` + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
    return ok;
  }
  D.pick = k => {
    const d = rec(k), no = reach(k); if (no) { logMsg(`🚫 ${who()} can't pick the lock: ${no}.`); return null; }
    if (!(d.lock > 0)) { logMsg(`🔓 ${cap(nameOf(k, d))} isn't locked.`); return null; }
    if (!(window.Tools && Tools.carries && Tools.carries("Thieves' Tools"))) { logMsg(`🚫 Picking a lock takes Thieves' Tools, and ${who()} ${verbFor(who(), 'has')} none in the Inventory.`); return null; }
    if (d.complex && inFight()) { logMsg(`🚫 A Complex lock takes 1 minute to pick: not in a fight.`); return null; }
    const why = actionWhy(); if (why) { logMsg(`🚫 ${who()} can't pick the lock now: ${why}.`); return null; }
    logMsg(`🗝️ **${who()} ${verbFor(who(), 'picks')} the lock** of ${nameOf(k, d)} (${LOCK[d.lock] || 'DC ' + d.lock}, ${d.complex ? 'Complex: 1 minute' : 'Simple: an action'}).`);
    const ok = lockCheck(d.lock); spendAction();
    if (ok) { d.lock = 0; logMsg(`🔓 The lock clicks open.`); } else logMsg(`❌ The lock holds.${d.complex ? ' (A minute has passed.)' : ''}`);
    save(); return ok;
  };
  D.lift = k => {
    const d = rec(k), no = reach(k); if (no) { logMsg(`🚫 ${who()} can't reach the bar: ${no}.`); return false; }
    if (!d.bar) { logMsg(`🪵 ${cap(nameOf(k, d))} isn't barred.`); return false; }
    const here = isObj(k) ? d.bar === 'here' : sideOf(k) === d.bar; if (!here) { logMsg(`🚫 The bar is on the other side of ${nameOf(k, d)}.`); return false; }
    const why = actionWhy(); if (why) { logMsg(`🚫 ${who()} can't lift the bar now: ${why}.`); return false; }
    spendAction(); d.bar = ''; logMsg(`🪵 ${who()} ${verbFor(who(), 'lifts')} the bar from its braces (the Utilize action): ${nameOf(k, d)} can be opened.`); save(); return true;
  };
  D.force = k => {
    const d = rec(k), no = reach(k) || (d.kind === 'object' ? 'that is not a door' : ''); if (no) { logMsg(`🚫 ${who()} can't force it: ${no}.`); return null; }
    if (d.open) { logMsg(`🚪 ${cap(nameOf(k, d))} is already open.`); return null; }
    if (!(d.lock > 0) && !d.bar) { logMsg(`🚪 ${cap(nameOf(k, d))} is neither locked nor barred: just open it.`); return null; }
    const why = actionWhy(); if (why) { logMsg(`🚫 ${who()} can't force it now: ${why}.`); return null; }
    const dc = stats(d).dc;
    logMsg(`💪 **${who()} ${verbFor(who(), 'tries')} to force ${nameOf(k, d)} open** (the Utilize action): Strength (Athletics) DC ${dc}.`);
    const total = quickRoll('str', false, 'athletics'), ok = total >= dc; spendAction();
    if (ok) { const what = [d.lock > 0 ? 'lock' : '', d.bar ? 'bar' : ''].filter(Boolean).join(' and '); d.lock = 0; d.bar = ''; d.forced = true; opened(k, d, 'forces open'); logMsg(`The ${what} ${what.includes(' and ') ? 'are' : 'is'} broken.`); }
    else { logMsg(`❌ ${cap(nameOf(k, d))} holds.`); save(); }
    return ok;
  };
  // An attack against the door or object, with a weapon from the Weapons list (or an Unarmed Strike).
  D.attack = (k, wid) => {
    const d = rec(k), no = reach(k); if (no) { logMsg(`🚫 ${who()} can't attack it: ${no}.`); return null; }
    if (d.broken) { logMsg(`🚫 ${cap(nameOf(k, d))} is already destroyed.`); return null; }
    const why = attackWhy(); if (why) { logMsg(`🚫 ${who()} can't attack now: ${why}.`); return null; }
    const F = window.SRDEngine && SRDEngine.features, p = window.FX && FX.profile ? FX.profile() : null;
    const w = (S.weapons || []).find(x => String(x.id) === String(wid)) || (S.weapons || [])[0] || null;
    let wp = null; try { wp = F && p ? (w ? F.weaponProfile(p, w) : F.unarmedAttack(p).wp) : null; } catch (e) { wp = null; }
    if (!wp) { logMsg('🚫 No weapon to attack with.'); return null; }
    const s = stats(d), ability = wp.ability || 'str', reasons = advSources(`attack_${ability}`);
    const r = d20Test('attack', ability, { adv: reasons.length > 0, reasons });
    const ex = r.extra && r.extra.total ? r.extra : null, total = r.roll + wp.toHit - r.penalty + (ex ? ex.total : 0);
    const hit = !r.autoFail && r.nat20 ? true : !r.autoFail && !r.nat1 && total >= s.ac;
    spendAttack();
    if (window.SpellFX && SpellFX.acted) SpellFX.acted('attacks');
    const nm = w ? w.name : 'Unarmed Strike';
    let line = `⚔️ **${who()} ${verbFor(who(), 'attacks')} ${nameOf(k, d)}** with ${nm}: ${r.autoFail ? '**automatic miss**' : `d20${r.raw} ${fmtMod(wp.toHit)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**`} vs AC ${s.ac}: **${hit ? (r.nat20 ? 'critical hit' : 'hit') : 'miss'}**.`;
    if (hit) {
      const type = String(wp.dmgType || 'bludgeoning').toLowerCase();
      const m = String(wp.dmgDice).match(/^(\d*)d(\d+)$/), dice = m ? `${(parseInt(m[1]) || 1) * (r.nat20 ? 2 : 1)}d${m[2]}` : String(wp.dmgDice || '1');
      const rr = /d/.test(dice) ? rollDice(dice) : { total: parseInt(dice) || 1, text: dice };
      let dmg = Math.max(1, rr.total + (wp.dmgBonus || 0));
      if (['poison', 'psychic'].includes(type)) { dmg = 0; line += ` Objects have Immunity to ${cap(type)} damage: no harm done.`; }
      else {
        const left = Math.max(0, hpOf(d) - dmg); d.hp = left;
        line += ` ${rr.text}${wp.dmgBonus ? ` ${fmtMod(wp.dmgBonus)}` : ''} = **${dmg}** ${cap(type)}: ${left} of ${s.max} HP left.`;
        if (left <= 0) { d.broken = true; d.lock = 0; d.bar = ''; line += ` 💥 **${cap(nameOf(k, d))} is destroyed.**`; if (d.kind !== 'object') { d.open = true; if (!isObj(k)) setWall(k, false); } }
      }
    }
    if (r.notes.length) line += `\n*${r.notes.join('; ')}*`;
    logMsg(line); save(); return { hit, total };
  };
  // Search the wall next to you for secret doors: one Wisdom (Perception) check against each hidden door's DC.
  D.search = () => {
    const s = st(), t = s && s.tokens && s.tokens[String(P.activeId)];
    if (!t) { logMsg(`🔎 ${who()} ${verbFor(who(), 'has')} no token on the map: roll Wisdom (Perception) and decide by hand (secret doors: DC 10, 15 or 20).`); return null; }
    const why = actionWhy(); if (why) { logMsg(`🚫 ${who()} can't search now: ${why}.`); return null; }
    const n = M()._ && M()._.sizeOf ? M()._.sizeOf(String(P.activeId)) : 1;
    // the 10-foot section of wall around you: grid lines within one square of your space
    const close = Object.entries(s.doors || {}).filter(([key, d]) => { if (!hidden(d)) return false; const e = parse(key); const x0 = t.x - 1, x1 = t.x + n + 1, y0 = t.y - 1, y1 = t.y + n + 1; return e.x >= x0 && e.x <= x1 && e.y >= y0 && e.y <= y1; });
    logMsg(`🔎 **${who()} ${verbFor(who(), 'searches')} the walls** for secret doors (the Search action): Wisdom (Perception).`);
    const total = quickRoll('wis', false, 'perception'); spendAction();
    const found = close.filter(([, d]) => total >= d.secret); found.forEach(([, d]) => { d.found = true; });
    logMsg(found.length ? `✅ ${found.length === 1 ? 'A secret door' : `${found.length} secret doors`} found, with the way to open ${found.length === 1 ? 'it' : 'them'}.` : '❌ Nothing found.');
    save(); return found.length;
  };
  // DM settings of a door on the map: { mat, big, lock, complex, bar ('' | 'a' | 'b'), secret }
  D.set = (k, props) => {
    const d = rec(k); if (!d) return false;
    const before = stats(d).max, had = hpOf(d);
    if (props.mat !== undefined && (d.kind === 'object' ? D.SUBSTANCE[props.mat] : D.DOOR[props.mat])) d.mat = props.mat;
    if (props.big !== undefined) d.big = Math.max(0, Math.min(2, parseInt(props.big) || 0));
    if (props.lock !== undefined) d.lock = [0, 10, 15, 20].includes(parseInt(props.lock)) ? parseInt(props.lock) : 0;
    if (props.complex !== undefined) d.complex = !!props.complex;
    if (props.bar !== undefined) d.bar = ['a', 'b', 'here', 'there'].includes(props.bar) ? props.bar : '';
    if (props.secret !== undefined) { d.secret = [0, 10, 15, 20].includes(parseInt(props.secret)) ? parseInt(props.secret) : 0; if (!d.secret) delete d.found; }
    if (props.found !== undefined) d.found = !!props.found;
    if (props.size !== undefined && D.SIZE[props.size]) d.size = props.size;
    if (props.fragile !== undefined) d.fragile = !!props.fragile;
    if (props.name !== undefined) d.name = String(props.name || '').slice(0, 60);
    const after = stats(d).max; if (after !== before) d.hp = Math.max(0, Math.min(after, had + (after - before)));
    save(); return true;
  };
  // the door or object in front of the party, off the map
  D.object = (props = {}) => {
    const kind = props.kind === 'object' ? 'object' : 'door';
    P.doorObj = { kind, mat: kind === 'object' ? 'wood' : 'wood', open: false };
    D.set('obj', props); P.doorObj.hp = stats(P.doorObj).max;
    const s = stats(P.doorObj);
    logMsg(`🚪 ${kind === 'door' ? `A ${(D.DOOR[P.doorObj.mat] || D.DOOR.wood).name.toLowerCase()}${P.doorObj.big ? ' (bigger)' : ''}` : `${P.doorObj.name || 'An object'} (${D.SUBSTANCE[P.doorObj.mat][0].toLowerCase()}, ${D.SIZE[P.doorObj.size || 'medium'][0].split(' (')[0]}, ${P.doorObj.fragile ? 'fragile' : 'resilient'})`}: AC ${s.ac}, ${s.max} HP${kind === 'door' ? `, DC ${s.dc} to force${P.doorObj.lock ? `; ${LOCK[P.doorObj.lock]}` : ''}${P.doorObj.bar ? `; barred ${P.doorObj.bar === 'here' ? 'on this side' : 'from the other side'}` : ''}` : ''}.`);
    save(); return P.doorObj;
  };

  // ---------- the map ----------
  if (window.Terrain) {
    const T = window.Terrain;
    if (T.paint) { const paint = T.paint; T.paint = function (fx, fy) { if (T.brush && T.brush() === 'door') { const cx = Math.floor(fx), cy = Math.floor(fy), rx = fx - cx, ry = fy - cy; const e = [[rx, cx, cy, 'v'], [1 - rx, cx + 1, cy, 'v'], [ry, cx, cy, 'h'], [1 - ry, cx, cy + 1, 'h']].sort((a, b) => a[0] - b[0])[0]; return D.paint({ x: e[1], y: e[2], o: e[3] }); } return paint.apply(this, arguments); }; }
    if (T.paintStart) { const ps = T.paintStart; T.paintStart = function () { painted = false; return ps.apply(this, arguments); }; }
    if (T.clear) { const cl = T.clear; T.clear = function () { const s = st(); if (s) s.doors = {}; return cl.apply(this, arguments); }; }
    if (T.draw) {
      const draw = T.draw;
      T.draw = function () {
        const out = draw.apply(this, arguments);
        try {
          if (D.reconcile()) save();
          const base = document.getElementById('bmTerrain'), s = st(); if (!base || !s) return out;
          let el = document.getElementById('bmDoors');
          if (!el || el.parentNode !== base.parentNode) { if (el) el.remove(); el = document.createElement('div'); el.id = 'bmDoors'; el.className = 'bm-terrain'; base.parentNode.insertBefore(el, base.nextSibling); }
          const sig = JSON.stringify(s.doors || {}) + '|' + s.cell + '|' + s.zoom + '|' + s.ox + '|' + s.oy;
          if (el.dataset.k !== sig) {
            const L = x => (s.ox + x * s.cell) * s.zoom, U = y => (s.oy + y * s.cell) * s.zoom, len = s.cell * s.zoom;
            el.innerHTML = Object.entries(s.doors || {}).map(([k, d]) => {
              if (hidden(d)) return '';                    // a secret door looks like the wall it hides in
              const e = parse(k), col = d.broken ? 'transparent' : d.open ? 'rgba(161,98,7,.35)' : d.lock > 0 || d.bar ? '#7c2d12' : '#a16207';
              const pos = e.o === 'v' ? `left:${L(e.x)}px;top:${U(e.y) + len * 0.15}px;height:${len * 0.7}px;width:7px;margin-left:-3.5px` : `left:${L(e.x) + len * 0.15}px;top:${U(e.y)}px;width:${len * 0.7}px;height:7px;margin-top:-3.5px`;
              const tip = `${(D.DOOR[d.mat] || D.DOOR.wood).name}${d.broken ? ', destroyed' : d.open ? ', open' : ', closed'}${d.lock > 0 ? ', locked' : ''}${d.bar ? ', barred' : ''}${d.secret ? ', secret' : ''}`;
              return `<u class="tr-edge ${e.o} tr-door" title="${esc(tip)}" style="${pos};background:${col};${d.open && !d.broken ? 'outline:1px dashed #a16207;' : ''}${d.broken ? 'outline:1px dotted #a8a29e;' : ''}"></u>`;
            }).join('');
            el.dataset.k = sig;
          }
        } catch (e) { console.error('Doors.draw', e); }
        return out;
      };
    }
  }

  // ---------- the window ----------
  const opt = (o, sel, label) => Object.keys(o).map(k => `<option value="${k}"${String(k) === String(sel) ? ' selected' : ''}>${esc(label ? label(k, o[k]) : o[k])}</option>`).join('');
  D.open = () => {
    const near = D.near(), weapons = (S.weapons || []).filter(w => w.name);
    const wsel = id => `<select id="${id}">${weapons.map(w => `<option value="${esc(String(w.id))}">${esc(w.name)}</option>`).join('') || '<option value="">Unarmed Strike</option>'}</select>`;
    const doorLine = ({ key, door: d, side }) => {
      const s = stats(d), state = d.broken ? 'destroyed' : d.open ? 'open' : 'closed';
      if (hidden(d)) return '';
      const b = [];
      if (!d.broken) { if (d.open) b.push(`<button class="mini-btn" data-dr="close:${key}">Close</button>`); else b.push(`<button class="mini-btn" data-dr="open:${key}">Open</button>`); }
      if (!d.open && d.lock > 0) b.push(`<button class="mini-btn" data-dr="pick:${key}">🗝️ Pick the lock</button>`);
      if (!d.open && d.bar && d.bar === side) b.push(`<button class="mini-btn" data-dr="lift:${key}">🪵 Lift the bar</button>`);
      if (!d.open && (d.lock > 0 || d.bar)) b.push(`<button class="mini-btn" data-dr="force:${key}">💪 Force (DC ${s.dc})</button>`);
      if (!d.broken) b.push(`${wsel(`drW_${key.replace(/,/g, '_')}`)} <button class="mini-btn" data-dr="attack:${key}">⚔️ Attack (AC ${s.ac})</button>`);
      const sets = `<details class="tiny"><summary>Door settings</summary>
        <select data-ds="mat">${opt(D.DOOR, d.mat, (k, v) => `${v.name}: AC ${v.ac}, ${v.hp} HP, DC ${v.dc}`)}</select>
        <select data-ds="big">${BIG.map((l, i) => `<option value="${i}"${(d.big || 0) === i ? ' selected' : ''}>${l || 'normal size'}</option>`).join('')}</select>
        <select data-ds="lock">${opt(LOCK, d.lock || 0)}</select> <label><input type="checkbox" data-ds="complex"${d.complex ? ' checked' : ''}> Complex lock</label>
        <select data-ds="bar"><option value="">not barred</option><option value="${side}"${d.bar === side ? ' selected' : ''}>barred on ${esc(whose(who()))} side</option><option value="${side === 'a' ? 'b' : 'a'}"${d.bar && d.bar !== side ? ' selected' : ''}>barred on the other side</option></select>
        <select data-ds="secret">${opt(SECRET, d.secret || 0)}</select>
        <button class="mini-btn" data-dr="set:${key}">Save</button></details>`;
      return `<div class="tracker-item" style="display:block" data-door="${key}"><strong>${esc((D.DOOR[d.mat] || D.DOOR.wood).name)}</strong> <span class="tiny muted">${state}${d.lock > 0 ? ' · ' + LOCK[d.lock] + (d.complex ? ', Complex' : '') : ''}${d.bar ? ` · barred ${d.bar === side ? 'on this side' : 'from the other side'}` : ''} · AC ${s.ac}, ${hpOf(d)}/${s.max} HP${d.secret ? ' · secret, found' : ''}</span><div class="tiny" style="margin-top:3px">${b.join(' ')}</div>${sets}</div>`;
    };
    const o = P.doorObj;
    const objLine = o ? (() => {
      const s = stats(o), b = [];
      if (o.kind === 'door' && !o.broken) { b.push(o.open ? '<button class="mini-btn" data-dr="close:obj">Close</button>' : '<button class="mini-btn" data-dr="open:obj">Open</button>'); if (!o.open && o.lock > 0) b.push('<button class="mini-btn" data-dr="pick:obj">🗝️ Pick the lock</button>'); if (!o.open && o.bar === 'here') b.push('<button class="mini-btn" data-dr="lift:obj">🪵 Lift the bar</button>'); if (!o.open && (o.lock > 0 || o.bar)) b.push(`<button class="mini-btn" data-dr="force:obj">💪 Force (DC ${s.dc})</button>`); }
      if (!o.broken) b.push(`${wsel('drW_obj')} <button class="mini-btn" data-dr="attack:obj">⚔️ Attack (AC ${s.ac})</button>`);
      return `<div class="tracker-item" style="display:block"><strong>${o.kind === 'door' ? esc((D.DOOR[o.mat] || D.DOOR.wood).name) : esc(o.name || 'Object')}</strong> <span class="tiny muted">${o.broken ? 'destroyed' : o.kind === 'door' ? (o.open ? 'open' : 'closed') : 'intact'}${o.lock > 0 ? ' · ' + LOCK[o.lock] : ''}${o.bar ? ` · barred ${o.bar === 'here' ? 'on this side' : 'from the other side'}` : ''} · AC ${s.ac}, ${hpOf(o)}/${s.max} HP</span><div class="tiny" style="margin-top:3px">${b.join(' ')}</div></div>`;
    })() : '';
    openModal('🚪 Doors, locks and objects', `
      ${st() && st().tokens && st().tokens[String(P.activeId)] ? (near.filter(n => !hidden(n.door)).length ? near.map(doorLine).join('') : `<p class="tiny">No door next to ${esc(who())} on the map. Put doors on grid lines with ⚙️ Set up → 🧱 Paint terrain → 🚪 Door.</p>`) + `<div class="tiny" style="margin:4px 0"><button class="mini-btn" data-dr="search">🔎 Search for secret doors</button> <span class="muted">the Search action, Wisdom (Perception)</span></div>` : `<p class="tiny">${esc(who())} ${verbFor(who(), 'has')} no token on the map: use a door or object you describe below.</p>`}
      <div class="tiny" style="margin-top:6px"><strong>A door or object in front of you</strong>
        <select id="drKind"><option value="door">a door</option><option value="object">an object</option></select>
        <select id="drMat">${opt(D.DOOR, 'wood', (k, v) => v.name)}</select>
        <select id="drSub" style="display:none">${opt(D.SUBSTANCE, 'wood', (k, v) => `${v[0]} (AC ${v[1]})`)}</select>
        <select id="drSize" style="display:none">${opt(D.SIZE, 'medium', (k, v) => v[0])}</select>
        <label id="drFragL" style="display:none"><input type="checkbox" id="drFrag"> fragile</label>
        <select id="drBig">${BIG.map((l, i) => `<option value="${i}">${l || 'normal size'}</option>`).join('')}</select>
        <select id="drLock">${opt(LOCK, 0)}</select>
        <select id="drBar"><option value="">not barred</option><option value="here">barred on this side</option><option value="there">barred from the other side</option></select>
        <input id="drName" placeholder="name (an object)" style="width:120px;display:none">
        <button class="mini-btn" data-dr="obj">Set it up</button></div>
      ${objLine}
      <p class="tiny muted" style="margin-top:6px">Doors (DMG): glass AC 13, 4 HP, DC 10 to force; wood 15, 18, 15; stone 17, 40, 20; metal 19, 72, 25. Locks: Inferior DC 10, Good 15, Superior 20 (Dexterity (Sleight of Hand) with Thieves' Tools; Simple: an action, Complex: 1 minute). Objects (PHB): AC by substance, HP by size; Immunity to Poison and Psychic damage.</p>`);
    const kindSel = $('drKind');
    const showKind = () => { const obj = kindSel.value === 'object'; ['drSub', 'drSize', 'drFragL', 'drName'].forEach(id => { $(id).style.display = obj ? '' : 'none'; }); ['drMat', 'drBig', 'drLock', 'drBar'].forEach(id => { $(id).style.display = obj ? 'none' : ''; }); };
    kindSel.onchange = showKind; showKind();
    document.querySelectorAll('#modalContent [data-dr]').forEach(b => {
      b.onclick = () => {
        const [cmd, ...rest] = b.dataset.dr.split(':'), key = rest.join(':');
        const wel = key ? $(key === 'obj' ? 'drW_obj' : `drW_${key.replace(/,/g, '_')}`) : null, wid = wel ? wel.value : null;
        let props = null;
        if (cmd === 'set') { const box = b.closest('[data-door]'); props = {}; box.querySelectorAll('[data-ds]').forEach(x => { props[x.dataset.ds] = x.type === 'checkbox' ? x.checked : x.value; }); }
        if (cmd === 'obj') { const obj = kindSel.value === 'object'; props = obj ? { kind: 'object', mat: $('drSub').value, size: $('drSize').value, fragile: $('drFrag').checked, name: $('drName').value } : { kind: 'door', mat: $('drMat').value, big: $('drBig').value, lock: $('drLock').value, bar: $('drBar').value }; }
        closeModal();
        if (cmd === 'open') D.openDoor(key); else if (cmd === 'close') D.closeDoor(key); else if (cmd === 'pick') D.pick(key); else if (cmd === 'lift') D.lift(key);
        else if (cmd === 'force') D.force(key); else if (cmd === 'attack') D.attack(key, wid); else if (cmd === 'search') D.search();
        else if (cmd === 'set') { D.set(key, props); logMsg(`🚪 Door settings saved.`); } else if (cmd === 'obj') D.object(props);
      };
    });
  };
  D.extras = () => [{ id: 'fx:Doors', name: 'Doors', cost: 'free', own: true, icon: '🚪', text: 'Doors next to you on the map, a door or object in front of you: open, pick the lock, force, break, search for secret doors.', run: D.open }];
})();
