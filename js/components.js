// =====================================================================
// COSTLY SPELL COMPONENTS (gap analysis nice-to-have, PHB chapter 7 "Components").
// A Material component with a price that the spell consumes (Revivify's diamond worth 300+ GP) has to be there to cast
// the spell, and is used up by the casting. js/spellcast.js asks here after every other check and before the slot is spent.
//   1. A line in the Inventory named for the material ("Diamond", "Diamond (300 GP)", "Diamond dust") is used up first.
//      A price in the line's name has to be at least the spell's price; a line with no price is taken at its word.
//   2. With no such line, a character you play is asked whether the price comes out of the purse (GP, then PP), as for
//      one bought earlier. An Auto companion never spends coins this way: without the material it does not cast.
//   3. With neither, the spell is not cast and nothing is spent.
// Costly materials a spell does not consume (Identify's pearl) are not checked: nothing tracks what a character keeps in
// a component pouch. A free hand for Somatic and Material components is not checked either (the sheet does not know what
// is in each hand). Verbal components and the Silence spell are in js/spellfx.js.
//   Components.costly(info)          [{ text, key, gp, consumed, each }]  every priced material in the spell's line
//   Components.check(info, targets)  null (nothing to pay), { no: reason } or { pay() } which uses it up and returns a log line
// =====================================================================
(function () {
  const C = window.Components = {};
  const num = t => parseInt(String(t).replace(/,/g, '')) || 0;
  const norm = t => String(t || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const LEAD = /^(?:a pinch of|a flask of|a pair of|a set of|the powder of|a|an|one|the|burning|rare)\s+/i;

  C.costly = i => {
    const m = /M\s*\((.*)\)\s*$/.exec(String((i && i.components) || '')); if (!m) return [];
    const txt = m[1].replace(/([a-z])\s*-\s+([a-z])/g, '$1$2'), all = /all of which the spell consumes/i.test(txt), each = /for each of the spell.s targets/i.test(txt);
    const re = /\s+worth\s+([\d,]+)\+?\s*GP/gi, out = []; let prev = 0, k;
    while ((k = re.exec(txt))) {
      let seg = txt.slice(prev, k.index).replace(/^.*which the spell consumes/i, '').replace(/^.*for each of the spell.s targets/i, '').replace(/^\s*each\b/i, '').replace(/^[\s,]*(?:and\s+)?/i, '').trim();
      const text = seg; let key = seg, was;
      do { was = key; key = key.replace(LEAD, ''); } while (key !== was);
      const after = txt.slice(re.lastIndex, re.lastIndex + 40);
      out.push({ text, key: norm(key), gp: num(k[1]), consumed: all || /^\s*(each)?,?\s*which the spell consumes/i.test(after), each });
      prev = re.lastIndex;
    }
    return out;
  };

  const qty = it => Math.max(0, parseInt(it.qty) || 0);
  // The Inventory line that is this material: its name holds the material's name, and a price in it is high enough.
  function stock(p, n) {
    if (!p.key) return null;
    const re = new RegExp('(^| )' + p.key.replace(/s$/, '') + '(s|es)?( |$)');
    return (S.inventory || []).find(it => {
      const nm = norm(it.name); if (qty(it) < n || !re.test(nm)) return false;
      if (/\b(dust|powder|powdered)\b/.test(nm) && !/\b(dust|powder|powdered)\b/.test(p.key)) return false;      // diamond dust is not a diamond
      const v = /([\d,]+)\s*\+?\s*gp/i.exec(String(it.name || ''));
      return !v || num(v[1]) >= p.gp;
    }) || null;
  }
  const coin = c => { const el = $(`cur-${c}`); return el ? Math.max(0, parseInt(el.value) || 0) : 0; };
  C.purse = () => coin('gp') + 10 * coin('pp');
  function spend(gp) {
    let g = coin('gp'), p = coin('pp');
    if (g >= gp) g -= gp;
    else { const pp = Math.ceil((gp - g) / 10); p -= pp; g = g + pp * 10 - gp; }
    if ($('cur-gp')) $('cur-gp').value = g; if ($('cur-pp')) $('cur-pp').value = p;
  }
  const isAuto = () => { const m = typeof memberById === 'function' ? memberById(P.activeId) : null; return !!(m && m.control === 'auto'); };
  const who = () => $('charName').value || 'You';

  C.check = (i, targets) => {
    const parts = C.costly(i).filter(p => p.consumed); if (!parts.length) return null;
    const plan = parts.map(p => { const n = p.each ? Math.max(1, (targets || []).length) : 1, line = stock(p, n); return { p, n, line, gp: line ? 0 : p.gp * n }; });
    const need = plan.reduce((t, x) => t + x.gp, 0), missing = plan.filter(x => !x.line);
    const list = missing.map(x => `${x.n > 1 ? x.n + ' × ' : ''}${x.p.text} worth ${x.p.gp.toLocaleString('en-US')}+ GP`).join(' and ');
    if (need) {
      if (isAuto()) return { no: `it needs ${list}, which the spell consumes, and none is in the Inventory` };
      if (C.purse() < need) return { no: `it needs ${list}, which the spell consumes. None is in the Inventory and the purse holds less than ${need.toLocaleString('en-US')} GP. Add the material to the Inventory when the character gets one (for example "${missing[0].p.key.replace(/^./, c => c.toUpperCase())} (${missing[0].p.gp} GP)")` };
      if (typeof confirm !== 'function' || !confirm(`${i.name || 'This spell'} needs ${list}, which the spell consumes.\n\nNone is in ${whose(who())} Inventory. Take ${need.toLocaleString('en-US')} GP from the purse as the price of one bought earlier?`)) return { no: `it needs ${list}, which the spell consumes, and none is in the Inventory` };
    }
    return {
      pay() {
        const bits = [];
        plan.forEach(x => {
          if (x.line) {
            x.line.qty = qty(x.line) - x.n; const left = x.line.qty;
            if (left <= 0) S.inventory = S.inventory.filter(it => it !== x.line);
            bits.push(`${x.line.name}${x.n > 1 ? ' × ' + x.n : ''} (${left > 0 ? left + ' left' : 'the last one'})`);
          }
        });
        if (need) { spend(need); bits.push(`${need.toLocaleString('en-US')} GP from the purse for ${missing.map(x => x.p.text).join(' and ')}`); }
        if (plan.some(x => x.line) && typeof renderInventory === 'function') renderInventory();
        return `💎 The spell consumes its material: ${bits.join('; ')}.`;
      }
    };
  };
  // For the Auto companion's spell choice (js/autocast.js): true when the material is missing.
  C.lacks = i => { const parts = C.costly(i).filter(p => p.consumed); return parts.some(p => !stock(p, 1)); };
})();
