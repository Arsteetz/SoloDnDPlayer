// =====================================================================
// GLOSSARY (NP-10): the `?` buttons beside the game's own words open one shared help box (a native <dialog>:
// it keeps the focus inside, Escape closes it and the focus goes back to the `?`). Used on index.html and engine.html.
//   Glossary.btn('free')  → the `?` button's HTML, named "What is Free play?"
// =====================================================================
const Glossary = (() => {
  const TERMS = {
    free: ['Free play', 'The solo way to run a campaign. You decide where the story goes; the oracle answers questions you can\'t, and the app keeps the time, the milestones and your progress. Nothing is scripted.'],
    pack: ['Scene pack', 'Ready-made fights and places from an adventure book you own. Use them whenever your story wants a fight or a place to explore. A pack brings no script, quests or flags.'],
    oracle: ['Dungeon Oracle', 'A way to explore a place without a map: each time you go on, the app picks an area you have not seen yet, and the boss area comes last. Its features may change and monsters may have moved.'],
    milestone: ['Milestone', 'Something important the party did: finished a quest, beat a boss, reached a place. Write it down when it happens. If your table levels by milestones, tick Level up with it.'],
    difficulty: ['Fight difficulty', 'How hard a fight is for your party at its level, from the rules\' XP budget. Low: easy. Moderate: a real fight. High: dangerous. Beyond High: too strong for your party now, and likely to kill a hero.'],
    chaos: ['Chaos', 'How wild and out of control the story is, from 1 to 9 in 10. High chaos makes the oracle say yes more often and makes scenes change more often. Calm scenes lower it.'],
  };
  function dlg() {
    let d = document.getElementById('glossaryDlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'glossaryDlg'; d.className = 'gloss-dlg'; d.setAttribute('aria-labelledby', 'glossaryTitle');
      d.innerHTML = '<h2 id="glossaryTitle"></h2><p id="glossaryText"></p><div class="gloss-btns"><button type="button" onclick="this.closest(\'dialog\').close()">Close</button></div>';
      d.addEventListener('click', e => { if (e.target === d) d.close(); });   // a click outside the box closes it
      document.body.appendChild(d);
    }
    return d;
  }
  function open(key) {
    const t = TERMS[key]; if (!t) return;
    const d = dlg();
    d.querySelector('#glossaryTitle').textContent = t[0]; d.querySelector('#glossaryText').textContent = t[1];
    if (!d.open) d.showModal();
    d.querySelector('button').focus();
  }
  const btn = key => TERMS[key] ? `<button type="button" class="gloss-q" aria-label="What is ${TERMS[key][0]}?" title="What is ${TERMS[key][0]}?" onclick="Glossary.open('${key}')">?</button>` : '';
  return { open, btn, TERMS };
})();
