// =====================================================================
// AMMUNITION, LOADING, TWO-HANDED, HEAVY (gap analysis nice-to-have, PHB chapter 6 weapon properties).
//   Ammunition  a bow, crossbow, sling, blowgun or firearm spends one piece from the inventory with each attack: Arrows,
//               Bolts, Sling Bullets, Needles, Firearm Bullets (a line whose name says so). With that line at 0 the
//               weapon can't be fired. A character with no such line at all is not tracking ammunition and shoots
//               freely, as before. After a fight half of what each character shot (rounded down) comes back.
//   Loading     one shot with that weapon for each action, Bonus Action or Reaction, however many attacks the
//               action gives. Not with the Crossbow Expert feat.
//   Two-Handed  can't be used while holding a Shield (the Shield box next to the Armor Class).
//   Heavy       Disadvantage on the attack with a Strength below 13 (melee) or a Dexterity below 13 (ranged).
//   Ammo.why(w)        why this weapon can't attack now, or ''     (the attack buttons and the Auto companions ask)
//   Ammo.fired(w, foe) one piece is spent, an Ammunition of Slaying one at its creature type (js/features-ui.js, when the attack is rolled)
//   Ammo.heavy(w, wp)  the reason for Disadvantage, or ''
//   Ammo.left(w)       pieces left, or null when not tracked       Ammo.recover()   after the fight
// A Beast form's attacks and thrown weapons are not ammunition.
// =====================================================================
(function () {
  const A = window.Ammo = {};
  const who = () => $('charName').value || 'You';
  const info = w => { try { const F = window.SRDEngine && SRDEngine.features; return F && F.weaponInfo && w ? F.weaponInfo(w.name) : null; } catch (e) { return null; } };
  const has = (wi, p) => !!wi && (wi.props || []).some(x => x === p || String(x).startsWith(p + ':'));
  const TYPES = [
    { key: 'Bolts', weapon: /crossbow/i, item: /\bbolts?\b/i },
    { key: 'Arrows', weapon: /bow/i, item: /\barrows?\b/i },
    { key: 'Sling Bullets', weapon: /sling/i, item: /sling bullet|bullets?,? ?\(?sling|^bullets?$/i },
    { key: 'Needles', weapon: /blowgun/i, item: /\bneedles?\b/i },
    { key: 'Firearm Bullets', weapon: /musket|pistol/i, item: /firearm bullet|bullets?,? ?\(?firearm|^bullets?$/i }];
  const typeOf = w => { const wi = info(w); if (!w || w.beast || !has(wi, 'A')) return null; return TYPES.find(t => t.weapon.test(wi.name || w.name)) || null; };
  const lines = (t, inv) => (inv || []).filter(i => i && t.item.test(String(i.name || '')));
  const qty = i => Math.max(0, parseInt(i.qty) || 0);
  A.typeOf = w => { const t = typeOf(w); return t ? t.key : null; };
  A.left = w => { const t = typeOf(w); if (!t) return null; const ls = lines(t, S.inventory); return ls.length ? ls.reduce((n, i) => n + qty(i), 0) : null; };
  const feat = n => (S.feats || []).some(f => String(typeof f === 'string' ? f : (f && f.name) || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '') === n) || (S.trackers || []).some(t => new RegExp(`^(Feat: )?${n}\\b`).test(t.name || ''));
  const turnSt = () => { if (!S.fx) S.fx = {}; if (!S.fx.turn) S.fx.turn = {}; return S.fx.turn; };

  A.why = w => {
    if (!w || w.beast) return '';
    const wi = info(w); if (!wi) return '';
    if (has(wi, '2') && S.shield) return `${w.name} needs two hands, and one holds a Shield`;
    const t = typeOf(w);
    if (t) { const n = A.left(w); if (n !== null && n <= 0) return `no ${t.key} left`; }
    if (has(wi, 'LD') && S.combat && S.combat.active && !feat('Crossbow Expert')) {
      const more = window.Battle && Battle.turn ? (Battle.turn().attacks || 0) > 0 : false;      // still inside the same Attack action
      if (more && (turnSt().loaded || {})[w.id]) return `${w.name} has the Loading property: one shot for each action`;
    }
    return '';
  };
  // ---------- Ammunition of Slaying (DMG 2024) ----------
  // An Inventory line named "... of Slaying" with the creature type in its name or notes ("Arrows of Slaying (Dragons)").
  // A shot at a creature of that type uses one of them, from any ammunition weapon unless the name says Arrows, Bolts...
  // On a hit: a DC 17 Constitution save, 6d10 Force damage on a fail or half on a success (js/features-ui.js), and the piece is spent.
  const CTYPES = ['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead'];
  const slaying = i => /\bof slaying\b/i.test(String(i && i.name || ''));
  const slayType = i => { const tx = `${i.name || ''} ${i.notes || ''}`.toLowerCase(); return CTYPES.find(c => new RegExp(`\\b${c}s?\\b`).test(tx)) || null; };
  const foeType = e => String(((window.Monsters && Monsters.def ? Monsters.def(e) : null) || {}).type || (e && e.type) || '').toLowerCase();
  const fits = (i, w) => { const n = String(i.name || ''); const named = TYPES.filter(t => t.item.test(n)); const t = typeOf(w); return !named.length || (!!t && named.includes(t)); };
  A.slayShot = null;
  A.fired = (w, target) => {
    A.slayShot = null;
    if (!w || w.beast) return;
    const wi = info(w); if (!wi) return;
    if (has(wi, 'LD')) { const ts = turnSt(); ts.loaded = ts.loaded || {}; ts.loaded[w.id] = true; }
    if (!typeOf(w)) return;
    const ft = target ? foeType(target) : '';
    const sl = ft && (S.inventory || []).find(i => slaying(i) && qty(i) > 0 && fits(i, w) && slayType(i) && ft.includes(slayType(i)));
    if (sl) { sl.qty = qty(sl) - 1; A.slayShot = { name: sl.name, type: slayType(sl) }; if (S.combat && S.combat.active) { S.fx.ammoUsed = S.fx.ammoUsed || {}; S.fx.ammoUsed[sl.name] = (S.fx.ammoUsed[sl.name] || 0) + 1; } if (typeof renderInventory === 'function') renderInventory(); return; }
    const t = typeOf(w);
    const ls = lines(t, S.inventory); if (!ls.length) return;
    const line = ls.filter(i => qty(i) > 0).sort((a, b) => (slaying(a) ? 2 : a.itemId ? 1 : 0) - (slaying(b) ? 2 : b.itemId ? 1 : 0))[0]; if (!line) return;      // plain ones before magic ones, Slaying ones last
    line.qty = qty(line) - 1;
    if (S.combat && S.combat.active) { S.fx.ammoUsed = S.fx.ammoUsed || {}; S.fx.ammoUsed[line.name] = (S.fx.ammoUsed[line.name] || 0) + 1; }
    if (typeof renderInventory === 'function') renderInventory();
    const left = A.left(w); if (left === 0) logMsg(`🏹 That was ${whose(who())} last of the ${t.key}.`);
  };
  // The hit of that shot (js/features-ui.js): the piece is used up (not recovered after the fight). Returns { name } once, or null.
  A.slayHit = () => { const x = A.slayShot; A.slayShot = null; if (x && S.fx && S.fx.ammoUsed && S.fx.ammoUsed[x.name] > 0) S.fx.ammoUsed[x.name]--; return x; };
  A.heavy = (w, wp) => {
    if (!w || w.beast) return '';
    const wi = info(w); if (!has(wi, 'H')) return '';
    const ranged = wp ? !!wp.ranged : w.range === 'ranged', k = ranged ? 'dex' : 'str';
    const score = typeof abilScore === 'function' ? abilScore(k) : 10;
    return score < 13 ? `Heavy weapon, ${k === 'dex' ? 'Dexterity' : 'Strength'} below 13` : '';
  };
  // After a fight: half of what each character shot, rounded down.
  A.recover = () => {
    const out = [];
    P.members.forEach(m => {
      const act = m.id === P.activeId, d = act ? S : (m.data || {}), used = d.fx && d.fx.ammoUsed; if (!used) return;
      Object.entries(used).forEach(([name, n]) => { const back = Math.floor(n / 2); const line = (d.inventory || []).find(i => i && i.name === name); if (back > 0 && line) { line.qty = qty(line) + back; out.push(`${act ? who() : memberName(m)}: ${back} of ${n} ${name}`); } });
      delete d.fx.ammoUsed;
    });
    if (out.length) { logMsg(`🏹 Ammunition recovered after the fight, half of what was shot (${out.join('; ')}).`); if (typeof renderInventory === 'function') renderInventory(); saveData(); }
    return out;
  };

  // The attack buttons: refuse before anything is spent.
  wrap('rollAttack', function (o, a) {
    const w = (S.weapons || []).find(x => x.id === a[0]); const no = w ? A.why(w) : '';
    if (no) { logMsg(`🚫 ${who()} can't attack with ${w.name}: ${no}.`); return undefined; }
    return o.apply(this, a);
  });
  wrap('endCombat', function (o, a) { const res = o.apply(this, a); try { A.recover(); } catch (e) { console.error(e); } return res; });
})();
