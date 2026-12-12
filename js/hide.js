// =====================================================================
// HIDE (gap analysis must-have 10): the Hide action makes a character hidden (2024 rules).
//   Hide.attempt(label)       the character on screen rolls Dexterity (Stealth) against DC 15. On a success it has the
//                             Invisible condition (source 'hidden') and the total is what a foe's Wisdom (Perception)
//                             check has to reach to find it. Called by the Hide button (js/battle.js) and by features
//                             that Hide as a Bonus Action (js/features-ui.js).
//   Hide.canHide(id)          { ok, why, note }: on the grid map a foe with a clear view stops it (it takes heavy
//                             obscurement, or Three-Quarters or Total Cover from every foe); without the map it is your call
//   Hide.isHidden(id)         true while that party member is hidden
//   Hide.seenBy(foe, members) the members that foe can aim at: not the hidden ones it can't see
//   Hide.search(foeId)        the foe's Search action: one Wisdom (Perception) roll against each hidden character's total
//   Hide.reveal(id, why)      no longer hidden
// Being hidden ends when the character makes an attack roll (after that roll, so it has Advantage), casts a spell with a
// Verbal component, is found, or the fight ends. The Invisible condition itself does the rest through the engine's rules:
// Advantage on its attack rolls, Disadvantage on attack rolls against it, no Opportunity Attacks against it.
// A computer-run monster attacks someone it can see; when everyone standing is hidden from it, it Searches.
// =====================================================================
(function () {
  const H = window.Hide = {};
  const condsOf = id => (id === P.activeId ? S.conditions : ((memberById(id) || {}).data || {}).conditions) || {};
  const nameOf = id => { const m = memberById(id); return m ? memberName(m) : 'Someone'; };
  const live = e => e && e.hp > 0 && !e.fled && !e.gone;
  const hid = id => { const c = condsOf(id).invisible; return c && typeof c === 'object' && c.source === 'hidden' ? c : null; };
  H.isHidden = id => !!hid(id);
  H.dc = id => { const c = hid(id); return c ? parseInt(c.dc) || 15 : 0; };
  const cantSee = (e, id) => { try { return window.Light && Light.blocker ? !!Light.blocker(e, id) : true; } catch (x) { return true; } };
  const redraw = () => { if (typeof renderConditions === 'function') renderConditions(); if (typeof renderRoster === 'function') renderRoster(); if (typeof renderEnemies === 'function') renderEnemies(); if (window.Battle && Battle.render) Battle.render(); };

  H.canHide = id => {
    const foes = S.enemies.filter(live); if (!S.combat.active || !foes.length) return { ok: true };
    // who has a clear view: not blocked by light or by what the character already is, and less than Three-Quarters Cover
    const light = e => { try { const lv = window.Light ? Light.level(id) : 'bright'; if (lv === 'heavy') return true; return lv === 'dark' && !/darkvision|blindsight|truesight/i.test(String(Light.senses(e) || '')); } catch (x) { return false; } };
    const cover = e => { try { const c = window.Terrain && Terrain.cover ? Terrain.cover(e, id) : ''; return c === 'three-quarters' || c === 'total'; } catch (x) { return false; } };
    const seeing = foes.filter(e => !light(e) && !cover(e));
    if (!seeing.length) return { ok: true };
    const onMap = !!(window.BattleMap && BattleMap.active && BattleMap.active() && BattleMap.placed && BattleMap.placed(id) && seeing.some(e => BattleMap.placed(e)));
    const names = seeing.slice(0, 3).map(e => e.name).join(', ') + (seeing.length > 3 ? '…' : '');
    if (onMap) return { ok: false, why: `${names} can see ${nameOf(id)}: hiding takes heavy obscurement, or Three-Quarters or Total Cover from every foe (move behind something, or set the cover on the card)` };
    return { ok: true, note: 'Hiding takes heavy obscurement or at least Three-Quarters Cover from every foe: the app sees none here, so that is your call.' };
  };

  H.attempt = label => {
    const id = P.activeId, who = $('charName').value || 'You', can = H.canHide(id);
    if (!can.ok) { logMsg(`🫥 ${who} can't hide: ${can.why}.`); return false; }
    const total = typeof SKILLS !== 'undefined' && SKILLS.stealth ? quickRoll(SKILLS.stealth, false, 'stealth') : quickRoll('dex');
    if (!(total >= 15)) { logMsg(`🫥 ${label ? label + ': ' : ''}${who} ${verbFor(who, 'fails')} to hide (${total} against DC 15).`); return false; }
    setCondition('invisible', true, 'hidden', null, true);
    const c = S.conditions.invisible;
    if (!c || typeof c !== 'object' || c.source !== 'hidden') { logMsg(`🫥 ${who} ${verbFor(who, 'rolls')} ${total}, but can't become hidden.`); return false; }
    c.dc = total;
    logMsg(`🫥 ${label ? label + ': ' : ''}**${who} ${verbFor(who, 'is')} hidden** (Invisible). A foe finds ${who === 'You' ? 'you' : 'them'} with a Wisdom (Perception) check of **${total}** or more. It ends when ${who === 'You' ? 'you attack or cast' : 'they attack or cast'} a spell with a Verbal component.${can.note ? `\n*${can.note}*` : ''}`);
    saveData(); redraw(); return true;
  };

  H.reveal = (id, why) => {
    if (!hid(id)) return false;
    if (id === P.activeId) setCondition('invisible', false, 'manual', null, true); else delete condsOf(id).invisible;
    if (why !== null) logMsg(`🫥 ${nameOf(id)} is no longer hidden${why ? ` (${why})` : ''}.`);
    saveData(); redraw(); return true;
  };

  // The party members foe e can aim at. A hidden one counts only when e sees it anyway (Blindsight, Truesight).
  H.seenBy = (e, members) => (members || []).filter(m => !(H.isHidden(m.id) && cantSee(e, m.id)));

  // The Search action of a monster: one d20 + its Wisdom (Perception) bonus, against the total of each hidden character.
  H.search = eid => {
    const e = S.enemies.find(x => String(x.id) === String(eid)); if (!e || !live(e)) return false;
    const hidden = P.members.filter(m => memberUp(m) && H.isHidden(m.id)); if (!hidden.length) return false;
    const m = window.Monsters && Monsters.def ? Monsters.def(e) : null;
    const bonus = m && m.skills && m.skills.perception !== undefined ? parseInt(m.skills.perception) || 0 : m && m.passivePerception ? parseInt(m.passivePerception) - 10 : m && m.abilities && m.abilities.wis ? Math.floor((m.abilities.wis - 10) / 2) : 0;
    const r = die(20), total = r + bonus;
    const found = hidden.filter(x => total >= H.dc(x.id));
    logMsg(`🔎 **${e.name}** takes the Search action: Wisdom (Perception) d20(${r}) ${bonus >= 0 ? '+' : '−'}${Math.abs(bonus)} = **${total}** against ${hidden.map(x => `${memberName(x)} (${H.dc(x.id)})`).join(', ')}: ${found.length ? `finds ${found.map(memberName).join(', ')}` : 'finds no one'}.`);
    found.forEach(x => H.reveal(x.id, null));
    saveData(); redraw(); return true;
  };
  // A Search button on a foe's card while you play the monsters yourself (js/battle.js).
  H.cardHTML = e => (S.combat.active && live(e) && P.members.some(m => memberUp(m) && H.isHidden(m.id)) ? `<button class="mini-btn" title="Search action: a Wisdom (Perception) check to find the hidden characters" onclick="Hide.search(${parseInt(e.id)})">🔎 Search</button>` : '');

  // ---------- being hidden ends ----------
  const logLen = () => ($('log') ? $('log').children.length : 0);
  const realLines = n0 => { const log = $('log'); const added = log ? [...log.children].slice(n0).map(x => x.textContent) : []; return added.length && !added.every(t => /^(🚫|⚠️)/.test(t)); };
  wrap('rollAttack', function (o, a) { const id = P.activeId, was = H.isHidden(id), n0 = logLen(); const res = o.apply(this, a); if (was && id === P.activeId && realLines(n0) && !(res && res.blocked)) H.reveal(id, 'an attack gives the position away'); return res; });
  wrap('castSpell', function (o, a) {
    const id = P.activeId, was = H.isHidden(id); if (!was) return o.apply(this, a);
    const s = (S.spells || []).find(x => x.id === a[0]); let verbal = true, attack = false;
    try { const i = s && window.Spells ? Spells.info(s) : null; if (i) { verbal = /(^|[\s,])V([\s,]|$)/.test(String(i.components || 'V')); attack = !!i.attack; } } catch (x) { /* keep the default */ }
    const res = o.apply(this, a);
    if (res === true && id === P.activeId && (verbal || attack)) H.reveal(id, verbal ? 'the spell has a Verbal component' : 'an attack gives the position away');
    return res;
  });
  ['rollSpellAttack', 'rollSpellAttackAndDamage'].forEach(n => wrap(n, function (o, a) { const id = P.activeId, was = H.isHidden(id), n0 = logLen(); const res = o.apply(this, a); if (was && id === P.activeId && realLines(n0)) H.reveal(id, 'an attack gives the position away'); return res; }));
  wrap('endCombat', function (o, a) { const res = o.apply(this, a); try { P.members.forEach(m => H.reveal(m.id, null)); } catch (e) { console.error(e); } return res; });
})();
