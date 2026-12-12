// =====================================================================
// THE APP SHELL (index.html and engine.html): the header's drop-down menus (Rest, More) and the Developer tools switch.
// UI and Accessibility Overhaul, Phase 1 (UI-01, NP-09, A11Y-11). Plain script, no dependencies, so both pages load it.
//
// A menu is   <div class="menu-wrap"><button class="menu-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="X">…</button>
//             <div class="menu" id="X" role="menu" hidden> <button role="menuitem">…</button> … </div></div>
// Enter / Space / ArrowDown on the button opens it with the focus on the first item (ArrowUp: the last); a mouse click opens it
// and leaves the focus on the button (ArrowDown then goes in). In the menu,
// ArrowUp / ArrowDown / Home / End move the focus, Escape closes it and puts the focus back on its button, Tab closes it and
// moves on. Choosing an item or clicking anywhere else closes it. A control in the menu that is not a menu item (the Level box)
// keeps its own keys.
// Developer tools: ?dev=1 in the address switches them on (and ?dev=0 off) and the choice is kept in this browser
// (localStorage soloDndDevTools). While off, everything with class "dev-only" is hidden: the Adventure page's Seed and its
// JSON action console (NP-09). The Rules Browser's 📦 Content tab has the switch too.
// =====================================================================
(function () {
  const DEV_KEY = 'soloDndDevTools';
  try {
    const m = /[?&]dev=([01])\b/.exec(location.search || '');
    if (m) localStorage.setItem(DEV_KEY, m[1]);
  } catch (e) { /* storage off: the switch just does not stick */ }
  const devOn = () => { try { return localStorage.getItem(DEV_KEY) === '1'; } catch (e) { return false; } };
  function applyDev() { document.documentElement.classList.toggle('dev-tools', devOn()); }
  applyDev();
  window.DevTools = { on: devOn, set(v) { try { localStorage.setItem(DEV_KEY, v ? '1' : '0'); } catch (e) { /* ignore */ } applyDev(); } };
  window.addEventListener('storage', e => { if (e.key === DEV_KEY) applyDev(); });

  const items = menu => [...menu.querySelectorAll('[role^="menuitem"]')].filter(n => !n.disabled && n.getClientRects().length);
  const btnOf = menu => document.querySelector(`[aria-controls="${menu.id}"]`);
  function close(menu, focusBtn) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    const b = btnOf(menu); if (b) { b.setAttribute('aria-expanded', 'false'); if (focusBtn) b.focus(); }
  }
  const closeAll = except => document.querySelectorAll('.menu[role="menu"]').forEach(m => { if (m !== except) close(m); });
  // keys: opened from the keyboard, so the focus moves into the menu. A mouse click leaves the focus on the button, as any header
  // button does, so the fight's Space (end the turn) works the same after it (js/battle.js) and never presses a rest by accident.
  function open(btn, last, keys = true) {
    const menu = document.getElementById(btn.getAttribute('aria-controls')); if (!menu) return;
    closeAll(menu);
    if (typeof btn.onMenuOpen === 'function') { try { btn.onMenuOpen(menu); } catch (e) { console.warn(e); } }
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
    if (!keys) return;
    const list = items(menu); const f = last ? list[list.length - 1] : list[0];
    if (f) f.focus();
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.menu-btn[aria-controls]');
    if (btn) { const m = document.getElementById(btn.getAttribute('aria-controls')); if (m && !m.hidden) close(m); else open(btn, false, e.detail === 0); return; }   // detail 0: Enter or Space, not the mouse
    const menu = e.target.closest && e.target.closest('.menu[role="menu"]');
    if (menu) { if (e.target.closest('[role^="menuitem"]')) close(menu); return; }   // a click on the Level box inside keeps it open
    closeAll();
  });
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('menu-btn') && t.getAttribute('aria-controls')) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); open(t, e.key === 'ArrowUp'); }
      else if (e.key === 'Escape') { const m = document.getElementById(t.getAttribute('aria-controls')); if (m && !m.hidden) { e.preventDefault(); e.stopPropagation(); close(m); } }
      return;
    }
    const menu = t.closest && t.closest('.menu[role="menu"]'); if (!menu || menu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(menu, true); return; }
    if (e.key === 'Tab') { close(menu, true); return; }   // the focus goes back to the menu's button, and Tab moves on from there
    if (!/^menuitem/.test(t.getAttribute('role') || '')) return;   // the Level box: its own arrow keys
    const list = items(menu), i = list.indexOf(t);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (go === undefined || !list.length) return;
    e.preventDefault(); e.stopPropagation();
    list[(go + list.length) % list.length].focus();
  }, true);
  window.Shell = { closeMenus: () => closeAll() };
})();
