// =====================================================================
// INITIATIVE: a surprise strike starts the fight. Loaded last.
// ---------------------------------------------------------------------
// The action economy (one Action, Extra Attack's count, one Bonus Action,
// one Reaction, movement) lives in js/battle.js and is only kept while a
// fight is running. With foes on the table and no fight started (Add
// enemies, or 📜 Load foes from the campaign) every attack used to be a
// free roll, so a hero could attack over and over and kill the foes
// without a turn ever passing.
//
// Now, as in Baldur's Gate 3, the first hostile act outside a fight is an
// opening surprise strike: a weapon attack, an Unarmed Strike / Grapple /
// Shove or a spell aimed at a living foe is made at once, and then
// Initiative is rolled straight away. The foes did not see it coming, so
// they are Surprised (2024 rules: Disadvantage on Initiative), unless the
// Play screen's surprise picker says the party is the one surprised. The
// fight then runs with the full action economy, and the striker still gets
// their own turn when it comes up. Only that one act is free: a second
// click is already inside the fight.
//
// Feature powers that harm or hinder a living foe (Breath Weapon, Turn Undead
// and other saves against foes, Flurry of Blows and other extra strikes,
// Hunter's Mark, Starry Form: Archer, Beast's Strike, Wrath of the Sea...) and
// a poison used on a foe are surprise strikes the same way (js/features-ui.js
// calls Initiative.strike). Buffs, heals and Rage stay free.
//
// Nothing starts if the act was refused (no ammunition, out of reach, no
// spell slot) or if the strike left no foe standing. Rolls with no living
// foe as the target (a door, a practice swing, a buff, a healing spell)
// are still free outside a fight.
//
// A fight sent over from the 📚 Adventure tab (engine.html: Fight / Ambush
// / "Play this fight") arrives as localStorage 'soloDndFightRequest'
// = { encounter, surprise: 'foes' | 'party' | null, at }. Play loads that
// encounter's foes and rolls Initiative.
// =====================================================================
(function () {
  'use strict';
  const I = window.Initiative = {};
  const REQ = 'soloDndFightRequest';
  const B = () => window.Battle || null;
  const who = () => ($('charName') && $('charName').value) || 'You';
  const liveFoe = e => !!(e && e.hp > 0 && S.enemies.includes(e));
  const foesStanding = () => S.enemies.some(e => e.hp > 0 && !(window.KnockOut && KnockOut.is && KnockOut.is(e)));
  const logLen = () => ($('log') ? $('log').children.length : 0);
  // The act was made when it logged something other than a refusal (🚫 / ⚠️) and did not answer { blocked }.
  const made = (res, n0) => {
    if (res === false || (res && res.blocked)) return false;
    const lines = $('log') ? [...$('log').children].slice(n0).map(x => x.textContent.trim()) : [];
    return lines.some(t => t && !/^(🚫|⚠️)/.test(t));
  };

  // A surprise strike: the act (act()) is made outside the fight, then Initiative is rolled.
  // what: "attacks", "casts Fire Bolt at"... for the log. Returns what the act returned.
  function strike(what, target, act) {
    if (S.combat.active || !liveFoe(target)) return act();
    const name = who(), tname = target.name, n0 = logLen();
    const res = act();
    if (S.combat.active || !made(res, n0)) return res;              // refused: nothing starts (or the act started a fight itself)
    if (!foesStanding()) { logMsg(`🗡️ **Surprise strike!** ${name} ${verbFor(name, what)} **${tname}** before anyone could react, and no foe is left standing.`); saveData(); return res; }
    const sel = $('btSurprise'), surprise = sel && sel.value === 'party' ? 'party' : 'foes';
    logMsg(`🗡️ **Surprise strike!** ${name} ${verbFor(name, what)} **${tname}** before anyone could react. Roll Initiative!${surprise === 'foes' ? ' The foes did not see it coming: they are **Surprised**.' : ''}`);
    window.startCombat({ surprise });
    return res;
  }
  I.strike = strike;

  wrap('rollAttack', function (o, a) {
    if (S.combat.active || !(S.weapons || []).some(w => w.id === a[0])) return o.apply(this, a);
    return strike('attacks', currentTarget(), () => o.apply(this, a));
  });
  wrap('castSpell', function (o, a) {
    if (!S.combat.active && window.Spells && Spells.info && Spells.targetKind) {
      const s = (S.spells || []).find(x => x.id === a[0]);
      let hostile = false; try { hostile = !!s && Spells.targetKind(Spells.info(s)) === 'foes'; } catch (e) { hostile = false; }
      if (hostile) {
        const ids = ((a[1] && a[1].targets) || []).filter(Boolean);
        const t = ids.length ? S.enemies.find(e => ids.some(x => String(x) === String(e.id)) && e.hp > 0) : currentTarget();
        return strike(`casts ${s.name} at`, t, () => o.apply(this, a));
      }
    }
    return o.apply(this, a);
  });
  if (B() && typeof B().unarmed === 'function') {
    const o = B().unarmed;
    B().unarmed = function (kind) {
      const args = arguments;
      if (S.combat.active) return o.apply(this, args);
      return strike(kind === 'grapple' ? 'grabs' : kind === 'shove' ? 'shoves' : 'strikes', currentTarget(), () => o.apply(this, args));
    };
  }

  // Feature powers that harm or hinder a living foe (Breath Weapon, Turn Undead, Flurry of Blows, Hunter's Mark...) are
  // surprise strikes too: js/features-ui.js passes them to strike(). So is a contact, ingested or inhaled poison used on a
  // foe (js/poisons.js; an injury poison only coats a weapon, and the hit with it starts the fight).
  if (window.Poisons && typeof Poisons.use === 'function') {
    const o = Poisons.use;
    Poisons.use = function (key, foeId) {
      const args = arguments, p = Poisons.LIST ? Poisons.LIST[key] : null;
      if (S.combat.active || !p || p.type === 'injury') return o.apply(this, args);
      const e = foeId !== undefined && foeId !== null ? S.enemies.find(x => String(x.id) === String(foeId)) : currentTarget();
      return strike(`uses ${p.name} on`, e, () => o.apply(this, args));
    };
  }

  // ---------- a fight sent over from the Adventure tab ----------
  const mapSurprise = v => v === 'foes' || v === 'enemy' ? 'foes' : v === 'party' ? 'party' : null;
  function takeRequest() {
    let req = null;
    try { req = JSON.parse(localStorage.getItem(REQ) || 'null'); } catch (e) { req = null; }
    if (!req || !req.encounter || !B() || !B().loadEncounter) return false;
    try { localStorage.removeItem(REQ); } catch (e) { /* it is asked for once */ }
    if (S.combat.active && P.campaignEncounter === req.encounter) { if (typeof showTab === 'function') showTab('play'); return true; }   // already being played here
    if (S.combat.active) { logMsg('🚫 The 📚 Adventure tab sent a fight here, but another fight is still running. Finish it, then pick the campaign fight under 📜 and press Load foes.'); return false; }
    if (!B().loadEncounter(req.encounter)) return false;
    if (typeof showTab === 'function') showTab('play');
    window.startCombat({ surprise: mapSurprise(req.surprise) });
    return true;
  }
  I.takeRequest = takeRequest;
  document.addEventListener('DOMContentLoaded', () => { try { takeRequest(); } catch (e) { console.error(e); } });
  window.addEventListener('storage', e => { if (e.key === REQ && e.newValue) { try { takeRequest(); } catch (x) { console.error(x); } } });
})();
