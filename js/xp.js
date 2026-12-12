// =====================================================================
// EXPERIENCE POINTS (gap analysis nice-to-have, PHB chapter 2 "Level Advancement").
// The sheet kept no XP total. When a fight ends, the XP of the defeated foes (their stat blocks' XP) is split evenly
// among the companions who are alive, and each one's total is kept with their saved character.
//   - A foe counts once, when it is at 0 Hit Points at the end of the fight (knocked out counts). One that fled does not.
//   - Foes an adventure put on the table are left to the adventure, which levels the party by its own milestones.
//   - The ⭐ line on the Play tab shows the total and what the next level needs; click it to type a total by hand.
//   - Reaching a level's total only says so in the log. Levelling up stays the sheet's Level box.
//   XP.of(id)      a member's total            XP.set(n, id)    type it
//   XP.levelFor(n) the level that total buys   XP.need(level)   the total a level needs
//   XP.award()     split the XP of the fallen (called when a fight ends)
// =====================================================================
(function () {
  const X = window.XP = {};
  const NEED = [0, 0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];   // PHB "Character Advancement"
  const fmt = n => String(parseInt(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');      // 14,000 (toLocaleString is slow, and this is drawn with the Play tab)
  const isMe = id => id === undefined || id === null || String(id) === String(P.activeId);
  const box = id => { if (isMe(id)) { if (!S.fx) S.fx = {}; return S.fx; } const m = memberById(id); if (!m) return {}; m.data = m.data || {}; m.data.fx = m.data.fx || {}; return m.data.fx; };
  const nameOf = id => (isMe(id) ? ($('charName').value || 'You') : memberName(memberById(id)));
  const levelOf = id => Math.max(1, Math.min(20, parseInt(isMe(id) ? charLevel() : (memberById(id).data || {}).level) || 1));
  X.need = level => NEED[Math.max(1, Math.min(20, parseInt(level) || 1))];
  X.levelFor = n => { let l = 1; for (let k = 2; k <= 20; k++) if ((parseInt(n) || 0) >= NEED[k]) l = k; return l; };
  X.of = id => Math.max(0, parseInt(box(id).xp) || 0);
  X.set = (n, id) => { box(id).xp = Math.max(0, parseInt(n) || 0); if (typeof saveData === 'function') saveData(); if (typeof renderPlay === 'function') renderPlay(); return X.of(id); };
  X.pending = () => (S.enemies || []).filter(e => e.hp <= 0 && !e.xpGiven && !e.campaign && !e.fled && !e.gone && (parseInt(e.xp) || 0) > 0);

  X.award = () => {
    const list = X.pending(); if (!list.length) return 0;
    const total = list.reduce((n, e) => n + (parseInt(e.xp) || 0), 0);
    const alive = P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m)));      // a summoned creature takes no share (js/summons.js)
    list.forEach(e => { e.xpGiven = true; });
    if (!alive.length) return 0;
    const each = Math.floor(total / alive.length), ready = [];
    alive.forEach(m => { const b = box(m.id); b.xp = (parseInt(b.xp) || 0) + each; const lv = levelOf(m.id); if (lv < 20 && X.levelFor(b.xp) > lv) ready.push(`${nameOf(m.id)} (level ${X.levelFor(b.xp)})`); });
    logMsg(`⭐ **${fmt(total)} XP** for ${list.length === 1 ? list[0].name : `${list.length} foes`}${alive.length > 1 ? `: ${fmt(each)} each for ${alive.map(m => nameOf(m.id)).join(', ')}` : ` to ${nameOf(alive[0].id)}`}.${ready.length ? `\n🎉 Enough XP to level up: ${ready.join(', ')}. Raise the Level box on the Character tab.` : ''}`);
    return total;
  };

  X.text = id => { const n = X.of(id), lv = levelOf(id); return lv >= 20 ? `${fmt(n)} XP` : `${fmt(n)} / ${fmt(X.need(lv + 1))} XP`; };
  X.chipHTML = () => {
    const n = X.of(), lv = levelOf(), up = lv < 20 && X.levelFor(n) > lv;
    return `<button class="action-btn" onclick="XP.edit()" title="Experience Points: the XP of defeated foes is split among the party when a fight ends. ${lv < 20 ? `Level ${lv + 1} needs ${fmt(X.need(lv + 1))}.` : ''}${up ? ' Enough to level up: raise the Level box on the Character tab.' : ''} Click to type a total."><span class="a-name">⭐ ${up ? '🎉 ' : ''}${X.text()}</span></button>`;
  };
  X.edit = () => { const v = typeof prompt === 'function' ? prompt(`${whose(nameOf(), 'Your')} Experience Points`, String(X.of())) : null; if (v === null || v === undefined || String(v).trim() === '' || isNaN(parseInt(v))) return; X.set(v); logMsg(`⭐ ${whose(nameOf(), 'Your')} Experience Points set to ${fmt(X.of())}.`); };

  wrap('endCombat', function (o, a) {
    const was = !!(S.combat && S.combat.active);
    const res = o.apply(this, a);
    try { if (was && X.award()) { saveData(); if (typeof renderPlay === 'function') renderPlay(); } } catch (e) { console.error(e); }
    return res;
  });
})();
