// =====================================================================
// LONG REST LIMITS (SRD 5.2.1 "Long Rest"). Loaded last, so it is checked before any other part of the app acts on a rest.
//   - A Long Rest needs at least 1 Hit Point: at 0 the character gets none of its benefits (nothing changes), unless Stable:
//     then 1 HP comes back first ("Stable": 1 HP after 1d4 hours) and the rest goes ahead. The dead stay dead.
//   - One Long Rest in 24 hours: the in-game day (📅 in the log head, js/journal.js) is moved by hand, so a second Long Rest on
//     the same day is not refused; the log says it is the second one that day (S.fx.longRestDay keeps the day of the last).
// Not covered: an interrupted rest (the app can't tell an hour of walking or fighting inside it; just don't press the button).
// =====================================================================
(function () {
  const o = window.takeLongRest; if (typeof o !== 'function') return;
  const day = () => (window.Journal && Journal.today ? Journal.today() : null);
  window.takeLongRest = function () {
    const who = ($('charName') && $('charName').value) || 'The character';
    if ((parseInt($('charHP').value) || 0) < 1) {
      const ds = S.deathSaves || {};
      if ((ds.failures || 0) < 3 && (ds.successes || 0) >= 3) {      // Stable: 1 HP after 1d4 hours, then the rest can start
        $('charHP').value = 1; S.deathSaves = { successes: 0, failures: 0 }; if (typeof hpChanged === 'function') hpChanged(true);
        logMsg(`🩹 ${who} is Stable and regains 1 Hit Point after 1d4 hours, then rests.`);
      } else { logMsg(`🚫 ${who} can't take a Long Rest at 0 Hit Points: it needs at least 1 Hit Point to start (${(ds.failures || 0) >= 3 ? 'dead: only magic such as Revivify brings them back' : 'heal them, or roll Death Saves until Stable'}).`); return false; }
    }
    const d = day(), last = S.fx && S.fx.longRestDay;
    const r = o.apply(this, arguments);
    if (d != null && last != null && +last === +d) logMsg(`*⌛ That is ${who}'s second Long Rest on day ${d}: the rules allow one in 24 hours. If a day has passed, press ➕ Next day on the Journal.*`);
    if (d != null) { S.fx = S.fx && typeof S.fx === 'object' ? S.fx : {}; S.fx.longRestDay = d; saveData(); }
    return r;
  };
})();
