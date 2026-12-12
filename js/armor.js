// =====================================================================
// ARMOR DETAILS (gap analysis nice-to-have; PHB chapter 6 / SRD "Armor" table: Strength and Stealth columns).
// The sheet picks armor as light, medium or heavy, so Stealth Disadvantage went to every heavy armor and no other,
// and the Strength column was not checked. Now the suit is read from the Inventory:
//   - a line marked worn (the character creator marks the armor it hands out), or else the first line whose name
//     holds an armor of the category picked next to the AC box ("Chain Mail", "+1 Scale Mail", "Plate Armor of ...").
//   Stealth     Disadvantage on Dexterity (Stealth) checks for Padded, Scale Mail, Half Plate, Ring Mail, Chain Mail,
//               Splint and Plate, and for no other armor. Mithral armor has none.
//   Strength    Chain Mail needs a Strength score of 13, Splint and Plate 15; below it the wearer's Speed is 10 feet
//               lower. Mithral armor has no Strength requirement.
//   With no suit found, it is as before: heavy armor gives Stealth Disadvantage, and no Strength check.
// Armor training (SRD 5.2.1 "Armor Training"): the class, multiclass, feat and option training is worked out in
// engine/features.js (trainingOf). Armor of the category picked next to the AC box that the character isn't trained with
// gives Disadvantage on Strength and Dexterity d20 Tests (js/utils.js d20Test) and no spellcasting (castSpell below); a
// Shield without training gives no AC bonus. Elven Chain counts as trained.
// Not covered: donning and doffing times outside a fight (only told in the log).
//   Armor.piece(d)   { name, cat, str, stealth, line } or null      d: the sheet S, or a companion's saved data
//   Armor.slow(d)    10 when the suit's Strength requirement is not met, else 0
//   Armor.stealth(d, cat)   true when Stealth checks have Disadvantage
// =====================================================================
(function () {
  const A = window.Armor = {};
  const LIST = A.LIST = [
    ['Studded Leather Armor', /\bstudded leather\b/, 'light', 0, false], ['Padded Armor', /\bpadded\b/, 'light', 0, true], ['Leather Armor', /\bleather\b/, 'light', 0, false],
    ['Hide Armor', /\bhide armou?r\b/, 'medium', 0, false], ['Chain Shirt', /\bchain shirt\b/, 'medium', 0, false], ['Scale Mail', /\bscale mail\b/, 'medium', 0, true],
    ['Breastplate', /\bbreastplate\b/, 'medium', 0, false], ['Half Plate Armor', /\bhalf[- ]plate\b/, 'medium', 0, true],
    ['Ring Mail', /\bring mail\b/, 'heavy', 0, true], ['Chain Mail', /\bchain mail\b/, 'heavy', 13, true], ['Splint Armor', /\bsplint\b/, 'heavy', 15, true], ['Plate Armor', /\bplate( armou?r| mail)?\b/, 'heavy', 15, true]
  ].map(([name, re, cat, str, stealth]) => ({ name, re, cat, str, stealth }));
  const isS = d => !d || d === S;
  const kindOf = name => { const n = String(name || '').toLowerCase().replace(/[’']/g, "'"); if (/\bshield\b/.test(n)) return null; return LIST.find(a => a.re.test(n)) || null; };
  const catOf = d => String((d && d.armor) || '').toLowerCase();
  const memo = new WeakMap();          // drawn with every character card: the last answer for this Inventory, while nothing in it changed
  A.piece = d => {
    d = d || S; const list = d.inventory || [], key = catOf(d) + '|' + list.map(i => `${i.name}~${i.qty}~${i.worn ? 1 : 0}~${i.equipped === false ? 0 : 1}`).join('|'), m = memo.get(list);
    if (m && m.key === key) return m.val;
    const val = pieceOf(d); memo.set(list, { key, val }); return val;
  };
  function pieceOf(d) {
    const inv = (d.inventory || []).filter(i => (parseInt(i.qty) || 0) > 0 && i.equipped !== false);
    const cat = catOf(d); if (cat === 'none') return null;
    let line = inv.find(i => i.worn && kindOf(i.name)) || null;
    if (line && cat && kindOf(line.name).cat !== cat) line = null;              // the category picked by hand wins over an old worn mark
    if (!line && ['light', 'medium', 'heavy'].includes(cat)) line = inv.find(i => { const k = kindOf(i.name); return k && k.cat === cat; }) || null;
    if (!line) return null;
    const k = kindOf(line.name), mithral = /\bmithral\b/i.test(line.name);
    return { name: k.name, cat: k.cat, str: mithral ? 0 : k.str, stealth: mithral ? false : k.stealth, line: line.name };
  }
  const strOf = d => (isS(d) ? abilScore('str') : parseInt(((d || {}).stats || {}).str) || 10);
  A.slow = d => { try { d = d || S; if (window.WildShape && WildShape.formFor(d)) return 0; const p = A.piece(d); return p && p.str && strOf(d) < p.str ? 10 : 0; } catch (e) { return 0; } };
  A.stealth = (d, cat) => { const p = A.piece(d || S); return p ? p.stealth : cat === 'heavy'; };
  const untrained = () => { try { return window.FX && FX.profile ? FX.profile().armorUntrained : null; } catch (e) { return null; } };
  A.untrained = untrained;
  // No spells in armor without training (a scroll is a cast too)
  const cast0 = window.castSpell;
  if (typeof cast0 === 'function') window.castSpell = function (...a) {
    const u = untrained();
    if (u) { logMsg(`🚫 ${($('charName') && $('charName').value) || 'You'} can't cast spells while wearing ${u} armor without training.`); if (window.Battle && Battle.render) Battle.render(); return false; }
    return cast0.apply(this, a);
  };
  A.hint = () => {
    const p = A.piece(S), u = untrained(); if (!p) return u ? `🛡️ ${u} armor without training: Disadvantage on STR and DEX rolls, no spells` : '';
    const bits = [`🛡️ ${p.line}`];
    if (u) bits.push('**no training: Disadvantage on STR and DEX rolls, no spells**');
    if (p.str) bits.push(abilScore('str') < p.str ? `needs STR ${p.str}: **Speed -10 ft**` : `STR ${p.str} met`);
    if (p.stealth) bits.push('Stealth Disadvantage');
    return bits.join(', ');
  };
})();
