// =====================================================================
// KNOCKING A CREATURE OUT (gap analysis nice-to-have, PHB "Knocking Out a Creature").
// A free "Knock out" switch among the character's buttons. While it is on, a melee weapon attack, Unarmed Strike or melee spell attack (Shocking Grasp) of
// that character that would reduce a foe to 0 Hit Points leaves it at 1 Hit Point with the Unconscious condition
// instead. The foe takes no turns, Auto companions leave it alone, and the fight ends without it once the others are
// down. It stays Unconscious until it regains Hit Points or someone gives first aid: an action and a DC 10 Wisdom
// (Medicine) check, the "Rouse" button on its card. You can still attack it yourself.
//   KnockOut.on() / toggle()      the switch of the character on screen (saved with the character)
//   KnockOut.is(foe)              knocked out: 1 Hit Point, Unconscious, by this rule
//   KnockOut.melee                set by js/features-ui.js and js/spellcast.js around a melee hit's damage
//   KnockOut.extras(), cardHTML(foe), rouse(foeId)
// A foe immune to the Unconscious condition (an Ettin, a Wraith) can't be knocked out: the blow drops it as usual.
// =====================================================================
(function () {
  const K = window.KnockOut = { melee: false };
  const who = () => $('charName').value || 'You';
  const on = c => (typeof isOn === 'function' ? isOn(c) : !!c);
  K.on = () => !!(S.fx && S.fx.knock);
  K.is = e => !!(e && e.ko && e.hp === 1 && on((e.conditions || {}).unconscious));
  const redraw = () => { saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); };
  K.toggle = () => { if (!S.fx) S.fx = {}; S.fx.knock = !S.fx.knock; logMsg(S.fx.knock ? `💤 **${who()}** ${verbFor(who(), 'fights')} to knock out: a melee hit that would drop a foe leaves it at 1 Hit Point, Unconscious.` : `💤 ${who()} no longer ${verbFor(who(), 'holds')} back.`); redraw(); return true; };
  K.extras = () => [{ id: 'fx:Knock out', name: 'Knock out', cost: 'free', own: true, toggle: true, on: K.on(), icon: '💤', text: 'Switch: a melee hit that would reduce a foe to 0 Hit Points leaves it at 1 Hit Point and Unconscious instead (PHB, Knocking Out a Creature).', run: K.toggle }];

  const o = window.damageEnemy;
  if (typeof o === 'function') window.damageEnemy = function (e, amount) {
    const melee = K.melee; K.melee = false;
    if (melee && K.on() && e && e.hp > 0 && amount > 0) {
      const res = (e.effects || []).find(x => x && x.mods && [].concat(x.mods.resist || []).includes('all'));
      const eff = res ? Math.floor(amount / 2) : amount;
      if (eff >= e.hp && window.Situations && Situations.condImmune(e, 'unconscious')) return `${o.call(this, e, amount)} ${e.name} is immune to the Unconscious condition: it can't be knocked out.`;
      if (eff >= e.hp) {
        e.hp = 1; e.conditions = e.conditions || {}; e.conditions.unconscious = { source: 'Knocked out' }; foeProne(e, 'Knocked out'); e.ko = true;
        const next = S.enemies.find(x => x.hp > 0 && !K.is(x));
        if (S.targetId === e.id) S.targetId = next ? next.id : null;
        if (window.Monsters && Monsters.sweep) Monsters.sweep();
        if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay();
        return `${e.name}: **knocked out** 💤 (1 HP, Unconscious).${next && S.targetId === next.id ? ` Now targeting ${next.name}.` : ''}`;
      }
    }
    return o.apply(this, arguments);      // the damage's type too (js/combat.js damageEnemy)
  };
  // First aid: an action, a DC 10 Wisdom (Medicine) check.
  K.rouse = id => {
    const e = S.enemies.find(x => String(x.id) === String(id)); if (!K.is(e)) return false;
    if (S.combat.active && window.Battle && Battle.myTurn && Battle.myTurn()) { const t = Battle.turn(); if (t.action && !t.extraActions) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} already used the action this turn.`); return false; } if (t.extraActions) t.extraActions--; else t.action = true; }
    // The sheet's own skill roll (d20Test): Advantage/Disadvantage, Guidance, Heroic Inspiration, the dice override, Reliable Talent...
    const total = quickRoll('wis', false, 'medicine', 10), ok = total >= 10;
    if (ok) { delete e.conditions.unconscious; delete e.ko; }
    logMsg(`🩹 **${who()}** ${verbFor(who(), 'gives')} ${e.name} first aid: Wisdom (Medicine) **${total}** vs DC 10: ${ok ? `${e.name} comes to, with 1 Hit Point.` : 'it stays Unconscious.'}`);
    redraw(); return ok;
  };
  K.cardHTML = e => (K.is(e) ? `<div class="bt-foe-note" style="font-size:12px;margin-top:3px;">💤 Knocked out · <a style="cursor:pointer;text-decoration:underline" onclick="event.stopPropagation();KnockOut.rouse('${String(e.id).replace(/[^\w:-]/g, '')}')" title="First aid: an action, a DC 10 Wisdom (Medicine) check">Rouse</a></div>` : '');
})();
