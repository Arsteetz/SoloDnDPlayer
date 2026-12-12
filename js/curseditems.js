// =====================================================================
// CURSED AND SENTIENT MAGIC ITEMS (SRD 5.2.1 magic items, DMG 2024 "Cursed Items", "Sentient Magic Items")
// ---------------------------------------------------------------------
// A cursed item: one whose text says "Cursed:" (Berserker Axe, Armor of Vulnerability, Demon Armor, Shield of Missile
// Attraction, Sword of Vengeance), or an Inventory line you mark cursed yourself (🧿 Cursed items → the item). Identify
// does not show a curse. Attuning to it (Demon Armor: putting it on) brings the curse onto the character; it shows itself
// then. While cursed the character can't end Attunement to it, can't take Demon Armor off, and won't part with a Berserker
// Axe or Sword of Vengeance (no removing or selling it). Remove Curse cast on the character, or the box's ✨ button,
// breaks every item curse on them: Attunement ends and the item can be put down. Kept per character in S.fx.curses.
// What each curse does here:
//   Berserker Axe          Disadvantage on attack rolls with other weapons. Damage from another creature: DC 15 Wisdom
//                          save or berserk: at the start of each turn the nearest creature it can see is its target
//                          (set as the target when a foe; said in the log when an ally); it ends when a turn starts with
//                          no creature within 60 feet, or when the fight ends.
//   Sword of Vengeance     Disadvantage on attack rolls with other weapons. Damage in a fight: DC 15 Wisdom save or it
//                          must attack the creature that dealt it until one of them drops to 0 Hit Points (its target
//                          each turn); out of reach is said in the log.
//   Armor of Vulnerability Resistance to one of Bludgeoning, Piercing or Slashing (rolled at Attunement, changeable in the
//                          box) while worn; Vulnerability to the other two while cursed, worn or not.
//   Demon Armor            can't be taken off; Disadvantage on attack rolls against demons and on saves against a demon's
//                          spells and abilities (js/monsters.js pcSave asks CursedItems.saveDis).
//   Shield of Missile      a foe's ranged weapon attack at another party member within 10 feet of the cursed one (on the
//   Attraction             battle map) targets the cursed one instead. Its Resistance to ranged damage is js/itemfx.js.
// Sentient items: 🧿 → 🗣️ Conflict: the character makes a Charisma save against DC 12 + the item's Charisma modifier;
// on a failure the item's demand (by hand). Artifacts: their text is the reminder; nothing here.
// Not covered: a curse found by other means than attuning (Identify never shows it), a sentient item's own senses,
// alignment and purpose (by hand).
//   CursedItems.isCursed(line), CursedItems.active(), CursedItems.breakAll(why), CursedItems.saveDis(foe),
//   CursedItems.conflict(chaScore, itemName), CursedItems.open(), CursedItems.extras()
// =====================================================================
(function () {
  if (!window.FX || !window.Equip) return;
  const C = window.CursedItems = {};
  const who = () => $('charName').value || 'You';
  const st = () => { if (!S.fx) S.fx = {}; return S.fx.curses || (S.fx.curses = {}); };
  const peek = () => (S.fx && S.fx.curses) || {};
  const defOf = line => (typeof itemDefOf === 'function' ? itemDefOf(line) : null);
  const nameOf = line => { const d = defOf(line); return (d && d.name) || (line && line.name) || ''; };
  const lineById = id => (S.inventory || []).find(i => String(i.id) === String(id)) || null;
  const KEEP = ['Berserker Axe', 'Sword of Vengeance'];             // "unwilling to part with it"
  const OTHER_WEAPONS = KEEP;                                         // Disadvantage with other weapons
  const PHYS = ['bludgeoning', 'piercing', 'slashing'];
  const redraw = () => { if (typeof saveData === 'function') saveData(); if (typeof renderInventory === 'function') renderInventory(); if (typeof renderConditions === 'function') renderConditions(); if (window.Battle && Battle.render) Battle.render(); };

  C.isCursed = line => { if (!line) return false; if (line.cursed) return true; const d = defOf(line); return !!(d && /\bCursed[.:]/.test(d.text || '')); };
  C.active = () => peek();
  const has = n => !!peek()[n];
  const curseOf = line => line ? Object.keys(peek()).find(n => String(peek()[n].line) === String(line.id)) : null;

  // the curse takes hold: at the end of the Attunement (or when Demon Armor goes on)
  function take(line) {
    const n = nameOf(line), c = st(); if (c[n]) return;
    c[n] = { line: line.id };
    if (n === 'Armor of Vulnerability') { if (!PHYS.includes(line.avType)) line.avType = PHYS[Math.floor(Math.random() * 3)]; c[n].resist = line.avType; }
    const what = { 'Berserker Axe': 'Disadvantage on attack rolls with other weapons; damage from another creature calls for a DC 15 Wisdom save or berserk', 'Sword of Vengeance': 'Disadvantage on attack rolls with other weapons; damage in a fight calls for a DC 15 Wisdom save or it must attack whoever dealt it', 'Armor of Vulnerability': `Resistance to ${c[n] && c[n].resist} damage, Vulnerability to ${PHYS.filter(t => t !== (c[n] && c[n].resist)).join(' and ')}`, 'Demon Armor': "it can't be taken off; Disadvantage on attack rolls against demons and on saves against their spells and abilities", 'Shield of Missile Attraction': 'a ranged weapon attack at someone within 10 feet of them targets them instead' }[n] || 'its curse, by hand';
    logMsg(`🧿 **The ${line.name} is cursed**, and the curse now holds ${who()}: ${what}. Only Remove Curse or similar magic ends it${KEEP.includes(n) ? `; ${who()} won't part with it` : ''}.`);
  }
  // Remove Curse or similar magic on the character on screen: every item curse ends, and with it the Attunement
  C.breakAll = why => {
    const c = peek(), names = Object.keys(c); if (!names.length) return [];
    names.forEach(n => { const line = lineById(c[n].line); delete st()[n]; if (line && line.attuned) { breaking = true; try { setItemAttuned(line.id, false); } finally { breaking = false; } } });
    logMsg(`✨ ${why || 'Remove Curse'}: the curse of the ${names.join(', ')} on ${who()} is broken${names.some(n => n !== 'Demon Armor') ? '; Attunement to it ends' : ''}.`);
    redraw(); return names;
  };
  let breaking = false;

  // ---------- what a curse forbids ----------
  const no = m => { logMsg(`🚫 ${m}`); redraw(); return false; };
  const att = Equip.attune;
  Equip.attune = function (id, on) {
    const line = lineById(id), n = curseOf(line);
    if (!on && n) return no(`${who()} can't end Attunement to the ${line.name}: it is cursed (Remove Curse first).`);
    return att.apply(this, arguments);
  };
  if (typeof window.setItemAttuned === 'function') {
    const sa = window.setItemAttuned;
    window.setItemAttuned = function (id, on) {
      const line = lineById(id);
      if (!on && line && curseOf(line) && !breaking) return no(`${who()} can't end Attunement to the ${line.name}: it is cursed (Remove Curse first).`);
      const res = sa.apply(this, arguments);
      try { if (on && line && line.attuned && C.isCursed(line)) { take(line); redraw(); } } catch (e) { console.error('CursedItems', e); }
      return res;
    };
  }
  const worn = Equip.setWorn;
  Equip.setWorn = function (id, on) {
    const line = lineById(id);
    if (!on && line && line.worn && nameOf(line) === 'Demon Armor' && (has('Demon Armor') || line.cursed)) return no(`${who()} can't take off the Demon Armor: it is cursed (Remove Curse first).`);
    const res = worn.apply(this, arguments);
    try { if (on && res && line && line.worn && nameOf(line) === 'Demon Armor') { take(line); redraw(); } } catch (e) { console.error('CursedItems', e); }
    return res;
  };
  if (typeof window.removeItem === 'function') {
    const rm = window.removeItem;
    window.removeItem = function (id) {
      const line = lineById(id), n = curseOf(line);
      if (n && (KEEP.includes(n) || (n === 'Demon Armor' && line.worn))) return no(`${who()} won't part with the ${line.name}: it is cursed (Remove Curse first).`);
      return rm.apply(this, arguments);
    };
  }

  if (window.Gear && Gear.sell) {
    const sell = Gear.sell;
    Gear.sell = function (itemId) { const line = lineById(itemId), n = curseOf(line); if (n && (KEEP.includes(n) || (n === 'Demon Armor' && line.worn))) return no(`${who()} won't part with the ${line.name}: it is cursed (Remove Curse first).`); return sell.apply(this, arguments); };
  }
  // ---------- attacks: other weapons, demons ----------
  const isDemon = e => { try { const m = window.Monsters && Monsters.def ? Monsters.def(e) : null; return /\bdemon\b/i.test(String((m && m.type) || (e && e.type) || '')); } catch (x) { return false; } };
  C.isDemon = isDemon;
  if (window.Situations && Situations.pcAttack) {
    const pa = Situations.pcAttack;
    Situations.pcAttack = function (w, wp, target) {
      const r = pa.apply(this, arguments); if (r && r.miss) return r;
      const why = [];
      try {
        const mine = OTHER_WEAPONS.find(n => has(n));
        if (mine && wp && !wp.unarmed) { const line = w && w.invId != null ? lineById(w.invId) : null; const same = (line && String(line.id) === String(peek()[mine].line)) || (w && new RegExp(mine, 'i').test(w.name || '')); if (!same) why.push(`the ${mine}'s curse (another weapon)`); }
        if (has('Demon Armor') && target && isDemon(target)) why.push('Demon Armor\'s curse (a demon)');
      } catch (e) { console.error('CursedItems', e); }
      if (!why.length) return r;
      return Object.assign({}, r || {}, { dis: [r && r.dis, ...why].filter(Boolean).join(', ') });
    };
  }
  // a save against a demon's spell or ability (js/monsters.js pcSave)
  C.saveDis = e => has('Demon Armor') && e && isDemon(e) ? 'Demon Armor\'s curse (a demon)' : '';

  // ---------- damage: Armor of Vulnerability; the save that a hit from a creature calls for ----------
  let pending = null;
  const inc = FX.incoming;
  FX.incoming = function (parts, ctx) {
    const res = inc.apply(this, arguments);
    try {
      const av = peek()['Armor of Vulnerability'];
      if (av && res && res.parts) {
        const line = lineById(av.line), resist = line && line.worn && line.attuned ? av.resist : null;
        let changed = false;
        res.parts = res.parts.map(x => {
          const t = String(x.type || '').toLowerCase(); let a = x.amount;
          if (t === resist && !(res.notes || []).includes(`Resistance to ${t}`) && a > 0) { a = Math.floor(a / 2); res.notes.push(`Resistance to ${t} (Armor of Vulnerability)`); changed = true; }
          if (PHYS.includes(t) && t !== av.resist && a > 0) { a *= 2; res.notes.push(`Vulnerability to ${t} (Armor of Vulnerability's curse)`); changed = true; }
          return a === x.amount ? x : Object.assign({}, x, { amount: a });
        });
        if (changed) { res.total = res.parts.reduce((n, x) => n + (x.amount || 0), 0); res.notes = [...new Set(res.notes)]; }
      }
      const src = ctx && ctx.source;
      if (src && S.enemies && S.enemies.includes(src) && res && res.total > 0 && (has('Berserker Axe') || has('Sword of Vengeance'))) { const p = pending = { id: src.id, name: src.name, member: String(P.activeId) }; setTimeout(() => { if (pending === p) pending = null; }, 0); }   // only for the damage this works out
    } catch (e) { console.error('CursedItems', e); }
    return res;
  };
  function wisSave(label) { return window.Hazards && Hazards.save ? Hazards.save('wis', 15, label) : quickRoll('wis', true, null, 15) >= 15; }
  if (typeof window.damagePlayer === 'function') {
    const dp = window.damagePlayer;
    window.damagePlayer = function (amt) {
      const p = pending; pending = null;
      const res = dp.apply(this, arguments);
      try {
        if (p && (parseInt(amt) || 0) > 0 && String(P.activeId) === p.member && (parseInt($('charHP').value) || 0) > 0) {
          const c = st();
          if (c['Berserker Axe'] && !c['Berserker Axe'].berserk) { if (!wisSave('Berserker Axe')) { c['Berserker Axe'].berserk = true; logMsg(`🪓 **${who()} ${verbFor(who(), 'goes')} berserk** (Berserker Axe): the nearest creature ${pron(who(), 'you', 'they')} can see or hear is ${pron(who(), 'your', 'their')} enemy; each turn ${pron(who(), 'you', 'they')} move as close as ${pron(who(), 'you', 'they')} can and take the Attack action against it. It ends when a turn starts with no creature within 60 feet.`); } }
          if (c['Sword of Vengeance'] && S.combat && S.combat.active && !c['Sword of Vengeance'].foe) { if (!wisSave('Sword of Vengeance')) { c['Sword of Vengeance'].foe = p.id; c['Sword of Vengeance'].foeName = p.name; logMsg(`⚔️ **${who()} ${verbFor(who(), 'is')} bound by the Sword of Vengeance**: ${pron(who(), 'you', 'they')} must attack ${p.name} until one of ${pron(who(), 'you', 'them')} drops to 0 Hit Points or ${pron(who(), 'you', 'they')} can't reach it.`); } }
          redraw();
        }
      } catch (e) { console.error('CursedItems', e); }
      return res;
    };
  }
  // ---------- the turn of a berserk or vengeful character ----------
  const live = e => e && e.hp > 0;
  const sq = k => { try { return BattleMap.state().tokens[k] || null; } catch (e) { return null; } };
  const sizeOf = k => { try { return BattleMap._.sizeOf(k) || 1; } catch (e) { return 1; } };
  function feetBetween(ka, kb) {
    const a = sq(ka), b = sq(kb); if (!a || !b) return null;
    const sa = sizeOf(ka), sb = sizeOf(kb), gx = Math.max(0, b.x - (a.x + sa), a.x - (b.x + sb)), gy = Math.max(0, b.y - (a.y + sa), a.y - (b.y + sb));
    return (Math.max(gx, gy) + 1) * 5;
  }
  C.feetBetween = feetBetween;
  // the creatures around the character on screen, nearest first: [{ foe | member, ft }]
  function around() {
    const me = String(P.activeId), map = window.BattleMap && BattleMap.on && BattleMap.on() && sq(me);
    const out = [];
    (S.enemies || []).filter(live).forEach(e => { const ft = map ? feetBetween(me, 'e:' + e.id) : (parseInt(e.dist) || 0); if (ft !== null) out.push({ foe: e, ft }); });
    if (map) P.members.filter(m => String(m.id) !== me && !(typeof memberDead === 'function' && memberDead(m))).forEach(m => { const ft = feetBetween(me, String(m.id)); if (ft !== null) out.push({ member: m, ft }); });
    return out.sort((a, b) => a.ft - b.ft);
  }
  C.turnStart = () => {
    const c = peek();
    const ax = c['Berserker Axe'];
    if (ax && ax.berserk) {
      const near = around().filter(x => x.ft <= 60);
      if (!near.length) { delete ax.berserk; logMsg(`🪓 ${whose(who(), 'Your')} berserk fury ends: no creature within 60 feet.`); }
      else { const t = near.filter(x => x.ft === near[0].ft); const pick = t[Math.floor(Math.random() * t.length)];
        if (pick.foe) { S.targetId = pick.foe.id; logMsg(`🪓 ${who()} ${verbFor(who(), 'is')} berserk: ${pron(who(), 'you', 'they')} must move as close as ${pron(who(), 'you', 'they')} can to **${pick.foe.name}** (${pick.ft} ft) and take the Attack action against it.`); }
        else logMsg(`🪓 ${who()} ${verbFor(who(), 'is')} berserk: the nearest creature is **${memberName(pick.member)}** (${pick.ft} ft), whom ${pron(who(), 'you', 'they')} must move to and attack (by hand).`); }
    }
    const sw = c['Sword of Vengeance'];
    if (sw && sw.foe) {
      const e = (S.enemies || []).find(x => String(x.id) === String(sw.foe));
      if (!live(e)) { logMsg(`⚔️ The Sword of Vengeance lets ${who()} go: ${sw.foeName} is down.`); delete sw.foe; delete sw.foeName; }
      else { S.targetId = e.id; logMsg(`⚔️ Sword of Vengeance: ${who()} must attack **${e.name}**${(parseInt(e.dist) || 0) > 5 ? ' (if it can\'t be reached for a melee attack, that ends it: by hand)' : ''}.`); }
    }
  };
  const ts = FX.turnStart;
  FX.turnStart = function () { try { C.turnStart(); } catch (e) { console.error('CursedItems', e); } return ts.apply(this, arguments); };
  const calm = () => { P.members.forEach(m => { const c = String(m.id) === String(P.activeId) ? peek() : ((((m.data || {}).fx) || {}).curses) || {}; if (c['Berserker Axe']) delete c['Berserker Axe'].berserk; if (c['Sword of Vengeance']) { delete c['Sword of Vengeance'].foe; delete c['Sword of Vengeance'].foeName; } }); };
  if (typeof window.endCombat === 'function') { const ec = window.endCombat; window.endCombat = function () { try { calm(); } catch (e) { console.error('CursedItems', e); } return ec.apply(this, arguments); }; }
  // a hero who drops to 0 Hit Points is no longer bound to the vengeance
  const zero = () => { if ((parseInt($('charHP').value) || 0) <= 0 && peek()['Sword of Vengeance'] && peek()['Sword of Vengeance'].foe) { delete st()['Sword of Vengeance'].foe; delete st()['Sword of Vengeance'].foeName; } };
  if (typeof window.hpChanged === 'function') { const hc = window.hpChanged; window.hpChanged = function () { const r = hc.apply(this, arguments); try { zero(); } catch (e) {} return r; }; }

  // ---------- Shield of Missile Attraction: a ranged weapon attack at someone near the cursed one ----------
  if (typeof window.enemyAttack === 'function') {
    const ea = window.enemyAttack;
    window.enemyAttack = function (id, idx, tid) {
      try {
        const e = (S.enemies || []).find(x => String(x.id) === String(id)), a = e && e.attacks ? e.attacks[idx] : null;
        const target = String(tid == null ? P.activeId : tid);
        const ranged = a && !a.spell && (window.Range && Range.foeCtx ? !!Range.foeCtx(e, a).ranged : a.kind === 'ranged');
        if (ranged && window.BattleMap && BattleMap.on && BattleMap.on()) {
          const holder = P.members.find(m => { if (String(m.id) === target || (typeof memberDead === 'function' && memberDead(m))) return false; const c = String(m.id) === String(P.activeId) ? peek() : ((((m.data || {}).fx) || {}).curses) || {}; return !!c['Shield of Missile Attraction']; });
          const ft = holder ? feetBetween(String(holder.id), target) : null;
          if (holder && ft !== null && ft <= 10) { logMsg(`🛡️ The **Shield of Missile Attraction**'s curse draws ${e.name}'s ${a.name} from ${(memberById(target) && memberName(memberById(target))) || 'its target'} to **${memberName(holder)}**.`); arguments[2] = holder.id; }
        }
      } catch (x) { console.error('CursedItems', x); }
      return ea.apply(this, arguments);
    };
  }
  // Remove Curse cast on a party member breaks their item curses
  if (typeof window.castSpell === 'function') {
    const cs = window.castSpell;
    window.castSpell = function (id, opts) {
      const s = (S.spells || []).find(x => x.id === id), res = cs.apply(this, arguments);
      try {
        if (res === true && s && /^Remove Curse$/i.test(s.name)) {
          const ids = (opts && opts.targets && opts.targets.length ? opts.targets : [P.activeId]).map(String).filter(x => memberById(x));
          asEach(ids, () => C.breakAll('Remove Curse'));
        }
      } catch (e) { console.error('CursedItems', e); }
      return res;
    };
  }

  // ---------- sentient items: Conflict ----------
  C.conflict = (cha, item) => {
    const score = parseInt(cha) || 10, mod = Math.floor((score - 10) / 2), dc = 12 + mod;
    const ok = window.Hazards && Hazards.save ? Hazards.save('cha', dc, `${item || 'a sentient item'}: Conflict`) : quickRoll('cha', true, null, dc) >= dc;
    logMsg(ok ? `🗣️ ${who()} ${verbFor(who(), 'holds')} out against ${item || 'the item'}'s will.` : `🗣️ **${item || 'The item'} has its way**: it makes its demand of ${who()} (by hand: what it wants, what it does if refused).`);
    return ok;
  };

  // ---------- the box ----------
  C.open = () => {
    const c = peek(), lines = (S.inventory || []).filter(i => defOf(i) || i.cursed);
    const av = c['Armor of Vulnerability'];
    const state = Object.keys(c).map(n => `${n}${c[n].berserk ? ' (berserk)' : ''}${c[n].foe ? ` (bound to ${c[n].foeName})` : ''}${n === 'Armor of Vulnerability' ? ` (Resistance: ${c[n].resist})` : ''}`);
    openModal('🧿 Cursed and sentient items', `<p class="muted">${esc(who())}: ${state.length ? esc(state.join('; ')) : 'no item curse.'} A curse shows itself when ${esc(who())} ${verbFor(who(), 'attunes')} to the item.</p>
      <div class="modal-choices">
      ${Object.keys(c).length ? `<button class="modal-choice-btn" id="ciBreak"><strong>✨ Remove Curse</strong><span>Cast on ${esc(who())}, or similar magic: every item curse on them ends, and Attunement to those items.</span></button>` : ''}
      ${av ? `<label>Armor of Vulnerability's Resistance <select id="ciAV">${PHYS.map(t => `<option ${t === av.resist ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
      ${lines.length ? `<p class="muted">Mark an item cursed yourself (a homebrew or found curse): ${lines.map(i => `<label><input type="checkbox" data-ci="${esc(String(i.id))}" ${i.cursed || C.isCursed(i) ? 'checked' : ''} ${!i.cursed && C.isCursed(i) ? 'disabled' : ''}> ${esc(i.name)}</label>`).join(' ')}</p>` : ''}
      <div class="modal-choice-btn"><strong>🗣️ A sentient item's Conflict</strong> <input id="ciItem" placeholder="the item" style="width:9em"> Charisma <input id="ciCha" type="number" min="1" max="30" value="14" style="width:4em"> <button class="mini-btn" id="ciConf">Roll</button><span class="muted">A Charisma save against DC 12 + the item's Charisma modifier; on a failure it makes its demand.</span></div>
      </div>`);
    if ($('ciBreak')) $('ciBreak').onclick = () => { closeModal(); C.breakAll('Remove Curse'); };
    if ($('ciAV')) $('ciAV').onchange = () => { const line = lineById(av.line); av.resist = $('ciAV').value; if (line) line.avType = av.resist; logMsg(`🛡️ The Armor of Vulnerability gives Resistance to ${av.resist}, Vulnerability to ${PHYS.filter(t => t !== av.resist).join(' and ')}.`); redraw(); };
    document.querySelectorAll('#modalContent input[data-ci]').forEach(x => { x.onchange = () => { const line = lineById(x.dataset.ci); if (!line) return; if (x.checked) line.cursed = true; else delete line.cursed; if (x.checked && line.attuned) take(line); redraw(); }; });
    $('ciConf').onclick = () => { const item = $('ciItem').value.trim(), cha = $('ciCha').value; closeModal(); C.conflict(cha, item); };
  };
  C.extras = () => [{ id: 'fx:Cursed items', name: Object.keys(peek()).length ? `Cursed items (${Object.keys(peek()).length})` : 'Cursed and sentient items', cost: 'free', own: true, icon: '🧿', text: 'Item curses (Remove Curse ends them), a sentient item\'s Conflict.', run: C.open }];
  const cursesOf = id => id === undefined || id === null || String(id) === String(P.activeId) ? peek() : ((((memberById(id) || {}).data || {}).fx || {}).curses) || {};
  C.chipHTML = id => { const c = cursesOf(id); return Object.keys(c).map(n => `<span class="chip chip-bad" title="${esc(n)}: cursed (Remove Curse ends it)">🧿 ${esc(n)}${c[n].berserk ? ' · berserk' : ''}${c[n].foe ? ' · vengeance' : ''}</span>`).join(''); };
  if (FX.extraActions) { const xa = FX.extraActions; FX.extraActions = function () { const out = xa.apply(this, arguments) || []; try { C.extras().forEach(x => out.push(x)); } catch (e) { console.error('CursedItems', e); } return out; }; }
  if (window.Hazards && Hazards.chipHTML) { const hc = Hazards.chipHTML; Hazards.chipHTML = function (id) { return hc.apply(this, arguments) + C.chipHTML(id); }; }   // on the party cards (js/battle.js)
})();
