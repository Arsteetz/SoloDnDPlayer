// =====================================================================
// SPELL SCROLLS (gap analysis nice-to-have; DMG chapter 7 / SRD "Spell Scroll").
// A scroll is an Inventory line that names its spell: "Spell Scroll: Fireball", "Scroll of Fireball",
// "Spell Scroll (Fireball)" or "Fireball scroll". (The catalogue's "Spell Scroll (Level 3)" names no spell: rename it.)
// While a character carries one, their buttons offer "Read scroll: Fireball".
//   - The spell has to be on the character's class spell list (Eldritch Knights and Arcane Tricksters read Wizard
//     scrolls). Otherwise the scroll is unintelligible and nothing is spent.
//   - It takes the spell's own casting time, uses no spell slot and no Material components, and does not count as the
//     one slot spell of the turn. The spell is cast at its own level.
//   - The scroll sets the save DC and the attack bonus: 13 and +5 up to level 2, 15 and +7 for levels 3-4, 17 and +9 for
//     5-6, 18 and +10 for 7-8, 19 and +11 for level 9.
//   - A spell of a higher level than the character can normally cast needs an ability check with their spellcasting
//     ability, DC 10 + the spell's level. On a failure the spell disappears from the scroll and the action is spent.
//   - Once the spell is cast the scroll crumbles: the line loses one from its count.
// The spell runs through the same code as a cast from the sheet (js/spellcast.js): targets, saves, concentration, range.
// A Reaction spell (Feather Fall, Hellish Rebuke) is read with the Reaction, on anyone's turn; js/reactions.js offers a Shield scroll
// when a hit would miss with +5 AC, and js/counterspell.js a Counterspell scroll when a foe casts.
// SPELLBOOK (PHB 2024 Wizard; DMG 2024 "Spell Scroll"), on the 🧰 Tools window's Spellbook tab for a Wizard:
//   - The book is the Wizard spells on the sheet plus the ones copied in (S.fx.spellbook, names). A spell in the book that is
//     not on the sheet can be prepared from there (onto the sheet), as when changing prepared spells after a Long Rest.
//   - Copying a Wizard spell of a level the Wizard can prepare (up to half the Wizard level, rounded up): 2 hours and 50 GP per
//     spell level. From a found spellbook it just takes the time and gold. From a Spell Scroll it also takes an Intelligence
//     (Arcana) check, DC 10 + the spell's level, and the scroll is destroyed whether the check succeeds or fails.
//   - A backup copy of the whole book: 1 hour and 10 GP per level of each spell in it (an Inventory line "Spellbook (copy)").
// Not covered: companions reading scrolls (only the character on screen), the in-game clock (the hours are logged).
//   Scrolls.list()            [{ item, spell, level, ok, why }]
//   Scrolls.read(itemId)      start reading (asks for targets like any spell)
//   Scrolls.numbers(level)    { dc, atk }
//   Scrolls.numbersFor(item, level)  the same, or a scribed scroll's own DC and attack bonus (item.dc, item.atk)
// =====================================================================
(function () {
  if (!window.Spells || !window.SRDEngine) return;
  const Q = window.Scrolls = {};
  const TABLE = { 0: [13, 5], 1: [13, 5], 2: [13, 5], 3: [15, 7], 4: [15, 7], 5: [17, 9], 6: [17, 9], 7: [18, 10], 8: [18, 10], 9: [19, 11] };   // SRD 5.2.1 "Spell Scroll"
  const who = () => $('charName').value || 'You';
  Q.numbers = level => { const r = TABLE[Math.max(0, Math.min(9, parseInt(level) || 0))]; return { dc: r[0], atk: r[1] }; };
  // a scroll scribed by a character keeps the scribe's numbers (js/tools.js)
  Q.numbersFor = (item, level) => item && parseInt(item.dc) > 0 ? { dc: parseInt(item.dc), atk: parseInt(item.atk) || 0 } : Q.numbers(level);
  Q.spellName = n => {
    const s = String(n || '').trim();
    const m = /^(?:spell\s+)?scroll\s*(?:of\s+|:|-|–)\s*(.+)$/i.exec(s) || /^spell\s+scroll\s*\((.+)\)$/i.exec(s) || /^(.+?)\s+(?:spell\s+)?scroll$/i.exec(s);
    return m ? m[1].replace(/\s*\((?:level\s*\d+|cantrip)[^)]*\)\s*$/i, '').trim() : '';
  };
  const find = name => { try { return name ? SRDEngine.findSpell(name) : null; } catch (e) { return null; } };
  // the spell lists you can read scrolls from: each of your classes (multiclass, js/multiclass.js), Wizard for an Eldritch Knight or Arcane Trickster
  const lists = () => {
    const mine = window.MC && MC.multi() ? MC.classes() : [{ className: ($('charClass') || {}).value || '', subClass: ($('charSubclass') || {}).value || '' }];
    const out = [];
    mine.forEach(({ className: c, subClass: sub }) => { if (c && !out.includes(c)) out.push(c); if (/eldritch knight|arcane trickster/i.test(sub || '') && !out.includes('Wizard')) out.push('Wizard'); });
    return out;
  };
  const topSlot = () => { let top = 0; for (let l = 1; l <= 9; l++) if (S.spellSlots[l] && (parseInt(S.spellSlots[l].max) || 0) > 0) top = l; return top; };
  Q.list = () => (S.inventory || []).filter(it => (parseInt(it.qty) || 0) > 0).map(item => {
    const spell = find(Q.spellName(item.name)); if (!spell) return null;
    const mine = lists(), ok = (spell.classes || []).some(c => mine.includes(c));
    return { item, spell, level: parseInt(spell.level) || 0, ok, why: ok ? '' : `${spell.name} is not on the ${mine.join(' or ') || 'character\'s'} spell list: the scroll is unintelligible` };
  }).filter(Boolean);
  const stale = s => s.scroll !== undefined || (s.fromScroll && !(S.concentration && S.concentration.spell === s.name));
  Q.cleanup = () => { if ((S.spells || []).some(stale)) { S.spells = S.spells.filter(s => !stale(s)); if (typeof renderSpells === 'function') renderSpells(); } };
  function crumble(item) { item.qty = (parseInt(item.qty) || 0) - 1; if (item.qty <= 0) S.inventory = S.inventory.filter(i => i !== item); if (typeof renderInventory === 'function') renderInventory(); }
  function spend(cost) {
    if (!S.combat || !S.combat.active || !window.Battle) return;
    const t = Battle.turn(); if (cost === 'bonus') t.bonus = true; else if (cost === 'action') { if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; }
    else if (cost === 'reaction') { if (window.FX && FX.reactionFree()) FX.useReaction(); else t.reaction = true; }
  }
  const costOf = spell => (['action', 'bonus'].includes(spell.castTime) ? spell.castTime : spell.castTime === 'reaction' ? 'reaction' : 'long');

  Q.read = itemId => {
    const d = Q.list().find(x => String(x.item.id) === String(itemId)); if (!d) return false;
    if (!d.ok) { logMsg(`🚫 ${who()} can't read the scroll: ${d.why}.`); return false; }
    const cost = costOf(d.spell);
    if (cost === 'reaction' && S.combat && S.combat.active && window.FX && !FX.reactionFree()) { logMsg(`🚫 ${who()} can't read the scroll of ${d.spell.name}: its Reaction is already used.`); return false; }
    if (cost === 'long' && S.combat && S.combat.active) { logMsg(`🚫 ${d.spell.name} takes ${d.spell.castTimeText || d.spell.castTime} to cast, also from a scroll: not in a fight.`); return false; }
    // a spell above what the character can normally cast: ability check, DC 10 + the spell's level
    if (d.level > topSlot()) {
      const ab = ($('spellAbility') || {}).value || 'int', dc = 10 + d.level;
      logMsg(`📜 ${d.spell.name} is a level ${d.level} spell, above what ${who()} can normally cast: ${ABILITY_NAMES[ab] || ab} check against DC ${dc}.`);
      const total = quickRoll(ab);
      if (!(total >= dc)) { crumble(d.item); spend(cost); logMsg(`❌ **${total}** against DC ${dc}: the spell disappears from the scroll with no other effect.`); saveData(); if (window.Battle && Battle.render) Battle.render(); return false; }
      logMsg(`✅ **${total}** against DC ${dc}: ${who()} can cast it.`);
    }
    Q.cleanup();
    const id = 9500000 + Math.floor(Math.random() * 400000);
    S.spells.push({ id, name: d.spell.name, level: d.level ? String(d.level) : 'C', prepared: true, scroll: d.item.id });
    if (S.combat && S.combat.active && window.Battle && Battle.castUI) {
      // picking the target: the scroll stands in for the slot here too, or a reader with no slot of that level is turned away
      const sl = d.level ? S.spellSlots[d.level] : null, keep = sl ? { max: sl.max, used: sl.used } : null, t = Battle.turn(), ss = t.slotSpell;
      try { if (sl) { sl.used = parseInt(sl.used) || 0; sl.max = sl.used + 1; } t.slotSpell = false; Battle.castUI(id); } finally { if (sl) { sl.max = keep.max; sl.used = keep.used; } t.slotSpell = ss; }
    } else window.castSpell(id);
    return true;
  };

  wrap('castSpell', function (o, a) {
    const id = a[0], s = (S.spells || []).find(x => x.id === id);
    if (s && s.fromScroll) {                                                       // a scroll's spell that attacks again later (Spiritual Weapon): the scroll's numbers still apply
      if (!(a[1] && a[1].repeat) || !(S.concentration && S.concentration.spell === s.name)) { Q.cleanup(); logMsg(`🚫 The scroll of ${s.name} is used up.`); return false; }
      const dcR = window.spellDC; try { window.spellDC = () => s.fromScroll.dc; Spells.scroll = s.fromScroll; return o.apply(this, a); } finally { window.spellDC = dcR; Spells.scroll = null; }
    }
    if (!s || s.scroll === undefined) return o.apply(this, a);
    const item = (S.inventory || []).find(i => String(i.id) === String(s.scroll) && (parseInt(i.qty) || 0) > 0);
    if (!item) { Q.cleanup(); logMsg(`🚫 The scroll of ${s.name} is gone.`); return false; }
    const lvl = s.level === 'C' ? 0 : parseInt(s.level) || 0, n = Q.numbersFor(item, lvl);
    const sl = lvl ? S.spellSlots[lvl] : null, keep = sl ? { max: sl.max, used: sl.used } : null;
    const t = S.combat && S.combat.active && window.Battle ? Battle.turn() : null, ss = t ? t.slotSpell : undefined;
    const dc0 = window.spellDC, c0 = Spells.castCount || 0; let res;
    try {
      if (sl) { sl.used = parseInt(sl.used) || 0; sl.max = sl.used + 1; }        // the scroll stands in for the slot
      if (t) t.slotSpell = false;                                                 // a scroll is not the turn's one slot spell
      window.spellDC = () => n.dc; Spells.scroll = { dc: n.dc, atk: n.atk, name: s.name };
      res = o.call(this, id, Object.assign({}, a[1] || {}, lvl ? { slot: lvl } : {}));
    } finally {
      window.spellDC = dc0; Spells.scroll = null;
      if (sl) { sl.max = keep.max; sl.used = keep.used; }
      if (t) t.slotSpell = ss;
    }
    if ((Spells.castCount || 0) > c0) {                                           // the spell was really cast (not only a target picker opened)
      crumble(item);
      const sp = find(s.name); if (sp && sp.castTime === 'reaction' && !(a[1] && a[1].repeat)) spend('reaction');
      const inf = Spells.info ? Spells.info(s) : null;
      if (inf && inf.repeat && S.concentration && S.concentration.spell === s.name) { delete s.scroll; s.fromScroll = { dc: n.dc, atk: n.atk, name: s.name }; }
      else S.spells = S.spells.filter(x => x !== s);
      logMsg(`📜 Read from a scroll (save DC ${n.dc}, spell attack ${fmtMod(n.atk)}, no spell slot). The scroll crumbles to dust.`);
      if (typeof renderSpells === 'function') renderSpells(); if (typeof renderSpellSlots === 'function') renderSpellSlots(); saveData(); if (window.Battle && Battle.render) Battle.render();
    }
    return res;
  });
  ['nextTurn', 'endCombat', 'switchMember', 'takeLongRest', 'takeShortRest'].forEach(nm => wrap(nm, function (o, a) { try { Q.cleanup(); } catch (e) {} return o.apply(this, a); }));

  // ---------- reading a scroll as a Reaction from js/reactions.js (Shield) and js/counterspell.js ----------
  Q.reactionScroll = name => Q.list().find(d => d.ok && norm(d.spell.name) === norm(name) && (parseInt(d.item.qty) || 0) > 0) || null;
  // a scroll read without the sheet's casting path (Counterspell): the check for a spell above what the reader can cast, then the scroll crumbles.
  // Returns { ok, dc, atk } (ok false: the check failed and the spell is gone).
  Q.useUp = (d) => {
    const n = Q.numbersFor(d.item, d.level); let ok = true;
    if (d.level > topSlot()) {
      const ab = ($('spellAbility') || {}).value || 'int', dc = 10 + d.level;
      logMsg(`📜 ${d.spell.name} is a level ${d.level} spell, above what ${who()} can normally cast: ${ABILITY_NAMES[ab] || ab} check against DC ${dc}.`);
      ok = quickRoll(ab) >= dc; logMsg(ok ? `✅ ${who()} can cast it.` : `❌ The spell disappears from the scroll with no other effect.`);
    }
    crumble(d.item); return { ok, dc: n.dc, atk: n.atk };
  };

  // ---------- the Wizard's spellbook ----------
  const norm = x => String(x || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  const lvlOf = sp => parseInt(sp.level) || 0;
  Q.wizardLevel = () => { if (window.MC && MC.multi()) return (MC.classes().find(c => c.className === 'Wizard') || {}).level || 0; return ($('charClass') || {}).value === 'Wizard' ? charLevel() : 0; };
  Q.wizard = () => Q.wizardLevel() > 0;
  Q.bookMax = () => Math.min(9, Math.ceil(Q.wizardLevel() / 2));
  const bookList = () => { S.fx = S.fx && typeof S.fx === 'object' ? S.fx : {}; if (!Array.isArray(S.fx.spellbook)) S.fx.spellbook = []; return S.fx.spellbook; };
  const onSheet = name => (S.spells || []).some(x => x.scroll === undefined && !x.fromScroll && norm(x.name) === norm(name));
  const wizSpell = sp => !!sp && (sp.classes || []).includes('Wizard');
  // the book: Wizard spells of level 1+ on the sheet and the ones copied in
  Q.book = () => {
    const out = new Map();
    (S.spells || []).forEach(x => { if (x.scroll !== undefined || x.fromScroll) return; const sp = find(x.name); if (wizSpell(sp) && lvlOf(sp) >= 1) out.set(sp.name, sp); });
    bookList().forEach(n => { const sp = find(n); if (sp) out.set(sp.name, sp); });
    return [...out.values()].sort((a, b) => lvlOf(a) - lvlOf(b) || a.name.localeCompare(b.name));
  };
  const inBook = name => Q.book().some(sp => norm(sp.name) === norm(name));
  const busy = () => (S.combat && S.combat.active ? 'copying takes hours, not a fight' : '');
  const copyWhy = sp => !Q.wizard() ? `${who()} ${verbFor(who(), 'is')} not a Wizard` : busy() || (!wizSpell(sp) ? `${sp ? sp.name : 'That'} is not a Wizard spell` : lvlOf(sp) < 1 ? 'cantrips are not copied' : lvlOf(sp) > Q.bookMax() ? `a level ${lvlOf(sp)} spell is above what ${who()} can prepare (level ${Q.bookMax()})` : inBook(sp.name) ? `${sp.name} is already in the spellbook` : '');
  Q.copyCost = sp => ({ hours: 2 * lvlOf(sp), gp: 50 * lvlOf(sp) });
  // Wizard spells of a level the Wizard can prepare that aren't in the book: a found spellbook can hold any of them
  Q.findable = () => Object.values(SRDEngine.SPELLS || {}).filter(sp => !copyWhy(sp)).sort((a, b) => lvlOf(a) - lvlOf(b) || a.name.localeCompare(b.name));
  Q.copyableScrolls = () => Q.list().filter(d => !copyWhy(d.spell));
  const pass = h => { if (window.Spells && Spells.passTime) Spells.passTime(h * 60, 'copying spells'); };
  const addToBook = sp => { if (!bookList().some(n => norm(n) === norm(sp.name))) bookList().push(sp.name); };
  Q.copy = (from, ref) => {
    const no = m => { logMsg(`🚫 ${m}`); return false; };
    const d = from === 'scroll' ? Q.list().find(x => String(x.item.id) === String(ref)) : null, sp = d ? d.spell : find(ref);
    if (from === 'scroll' && !d) return no('That scroll is gone.');
    const why = copyWhy(sp); if (why) return no(`Can't copy ${sp ? sp.name : ref}: ${why}.`);
    const c = Q.copyCost(sp);
    if (!Gear.pay(c.gp * 100)) return no(`${who()} can't afford the ${c.gp} GP of inks to copy ${sp.name}.`);
    pass(c.hours);
    if (d) {
      logMsg(`📖 **${who()}** ${verbFor(who(), 'copies')} ${sp.name} (level ${lvlOf(sp)}) from a scroll: ${c.hours} hours, ${c.gp} GP. Intelligence (Arcana) check against DC ${10 + lvlOf(sp)}.`);
      const ok = quickRoll('int', false, 'arcana', 10 + lvlOf(sp)) >= 10 + lvlOf(sp);
      crumble(d.item);
      if (!ok) { logMsg(`❌ The copy fails, and the scroll of ${sp.name} is destroyed.`); saveData(); return false; }
      addToBook(sp); logMsg(`✅ ${sp.name} is in the spellbook. The scroll is destroyed.`);
    } else { addToBook(sp); logMsg(`📖 **${who()}** ${verbFor(who(), 'copies')} ${sp.name} (level ${lvlOf(sp)}) into the spellbook: ${c.hours} hours, ${c.gp} GP.`); }
    saveData(); return true;
  };
  Q.prepare = name => {
    const sp = find(name); if (!sp || !inBook(sp.name)) return false;
    if (onSheet(sp.name)) return false;
    S.spells.push({ id: newId(), name: sp.name, level: String(lvlOf(sp)), damage: sp.damage ? sp.damage.map(x => `${x.dice} ${x.type || ''}`.trim()).join(' + ') : '', slug: SRDEngine.spellSlug(sp.name) });
    logMsg(`📖 ${who()} ${verbFor(who(), 'prepares')} ${sp.name} from the spellbook (prepared spells change after a Long Rest).`);
    if (typeof renderSpells === 'function') renderSpells(); saveData(); return true;
  };
  Q.backupCost = () => { const n = Q.book().reduce((t, sp) => t + lvlOf(sp), 0); return { hours: n, gp: 10 * n }; };
  Q.backup = () => {
    const no = m => { logMsg(`🚫 ${m}`); return false; };
    if (!Q.wizard()) return no(`${who()} ${verbFor(who(), 'is')} not a Wizard.`); if (busy()) return no(`Can't copy the spellbook now: ${busy()}.`);
    const c = Q.backupCost(); if (!c.hours) return no('The spellbook holds no spells of level 1 or higher.');
    if (!Gear.pay(c.gp * 100)) return no(`${who()} can't afford the ${c.gp} GP of inks and a book to copy the spellbook.`);
    pass(c.hours);
    const line = (S.inventory || []).find(i => !i.fast && norm(i.name) === 'spellbook (copy)');
    if (line) line.qty = (parseInt(line.qty) || 0) + 1; else S.inventory.push({ id: newId(), name: 'Spellbook (copy)', qty: 1 });
    logMsg(`📖 **${who()}** ${verbFor(who(), 'copies')} the whole spellbook (${Q.book().length} spells): ${c.hours} hours, ${c.gp} GP.`);
    if (typeof renderInventory === 'function') renderInventory(); saveData(); return true;
  };
  Q.bookHTML = () => {
    if (!Q.wizard()) return '<p class="muted">Only a Wizard keeps a spellbook.</p>';
    const book = Q.book(), b = Q.backupCost(), sc = Q.copyableScrolls(), found = Q.findable();
    return `<p class="muted tiny">${esc(who())} can copy Wizard spells up to level ${Q.bookMax()}: 2 hours and 50 GP per spell level. A scroll also takes an Arcana check (DC 10 + the level) and is destroyed either way.</p>
      <div style="max-height:30vh;overflow:auto">${book.map(sp => `<div class="tracker-item"><span style="flex:2">${esc(sp.name)} <span class="tiny muted">level ${lvlOf(sp)}</span></span>${onSheet(sp.name) ? '<span class="tiny muted">on the sheet</span>' : `<button class="mini-btn" data-prep="${esc(sp.name)}">Prepare</button>`}</div>`).join('') || '<span class="muted">No spells of level 1 or higher yet.</span>'}</div>
      <div class="tiny" style="margin-top:6px"><strong>📜 From a scroll</strong>: ${sc.length ? `<select id="bookScroll">${sc.map(d => `<option value="${esc(String(d.item.id))}">${esc(d.spell.name)} (level ${d.level}, ${Q.copyCost(d.spell).gp} GP)</option>`).join('')}</select> <button class="mini-btn" id="bookScrollGo">Copy</button>` : '<span class="muted">no scroll of a Wizard spell that can be copied</span>'}</div>
      <div class="tiny" style="margin-top:6px"><strong>📖 From a found spellbook</strong>: ${found.length ? `<select id="bookFound">${found.map(sp => `<option>${esc(sp.name)}</option>`).join('')}</select> <button class="mini-btn" id="bookFoundGo">Copy</button>` : '<span class="muted">nothing left to copy</span>'}</div>
      <div class="tiny" style="margin-top:6px"><strong>📚 Backup copy</strong>: ${b.hours} hours, ${b.gp} GP <button class="mini-btn" id="bookBackup"${b.hours ? '' : ' disabled'}>Copy the book</button></div>`;
  };
  Q.bindBook = again => {
    document.querySelectorAll('#modalContent [data-prep]').forEach(x => { x.onclick = () => { Q.prepare(x.dataset.prep); again(); }; });
    if ($('bookScrollGo')) $('bookScrollGo').onclick = () => { Q.copy('scroll', $('bookScroll').value); again(); };
    if ($('bookFoundGo')) $('bookFoundGo').onclick = () => { Q.copy('book', $('bookFound').value); again(); };
    if ($('bookBackup')) $('bookBackup').onclick = () => { Q.backup(); again(); };
  };

  Q.extras = () => Q.list().map(d => {
    const n = Q.numbersFor(d.item, d.level), cost = costOf(d.spell);
    return { id: `fx:Scroll ${d.item.id}`, name: `Read scroll: ${d.spell.name}`, cost: cost === 'long' ? 'free' : cost, own: true, spends: true, icon: '📜',
      text: d.ok ? `${d.level ? 'Level ' + d.level : 'Cantrip'} · ${d.spell.castTimeText || d.spell.castTime} · save DC ${n.dc}, spell attack ${fmtMod(n.atk)} · no spell slot, no Material components. The scroll crumbles.${d.level > topSlot() ? ` Above what you can cast: check against DC ${10 + d.level} first.` : ''}` : `${d.why}.`,
      run: () => Q.read(d.item.id) };
  });
})();
