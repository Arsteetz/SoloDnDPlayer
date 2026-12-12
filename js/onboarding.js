// =====================================================================
// START AN ADVENTURE (NP-02, NP-13, UI-04): the first-visit panel in the middle of 🎲 Play.
// ---------------------------------------------------------------------
// While no party member has a class, Play shows this panel instead of the log, and the party cards, the
// composer and the scene panel stay hidden (a placeholder "Unnamed Adventurer" is not a hero). The header's
// "Start here" opens it again at any time. Two journeys, each made only of existing steps:
//   J1 New hero, new world:        Builder.open() → the Adventure page adds the party and starts Free play → back on Play
//   J2 Play a ready-made adventure: book-pack consent (reloads) → pick a pack → Builder.open({ level }) or a hero you have
//                                  → the Adventure page adds the party, starts Free play and shows that pack
// Progress is kept in localStorage 'soloDndOnboarding' = { journey, step, pack } so a reload (the pack switch) resumes.
// The Adventure page reads the one-shot 'soloDndAutoStart' = { journey, pack } (engine/adventure.js autoStart).
// =====================================================================
(function () {
  'use strict';
  const KEY = 'soloDndOnboarding';
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  const write = o => { try { if (o) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch (e) { /* the panel still works for this visit */ } };
  let view = null;          // null: shown only when there is no hero; 'start' | 'packs' | 'hero': shown on request
  const hasHero = () => !!($('charClass') && $('charClass').value) || (typeof P !== 'undefined' && P.members && P.members.some(m => m.id !== P.activeId && m.data && m.data.className));
  const packs = () => Object.values((window.SRDEngine && SRDEngine.MODULES) || {}).filter(m => m.id !== 'sandbox' && (m.scenes || []).some(sc => (sc.encounters || []).length));
  const levels = m => (Array.isArray(m.levels) ? `levels ${m.levels[0]} to ${m.levels[1]}` : '');
  const savedHeroes = () => (typeof savedChars === 'function' ? savedChars() : []).filter(c => c && c.data && c.data.className);

  function startHTML() {
    return `<h2 class="onboard-title" id="onboardTitle">Start an adventure</h2>
      <p class="muted">Pick how you want to begin. The app rolls the dice and keeps the rules; you tell the story. Everything saves in this browser.</p>
      <div class="onboard-choices">
        <button class="onboard-choice" id="obNew" onclick="Onboarding.newHero()"><b>New hero, new world</b><span>Make a character step by step, then begin your own story. The oracle answers your questions.</span></button>
        <button class="onboard-choice" id="obPack" onclick="Onboarding.packs()"><b>Play a ready-made adventure</b><span>Fights and places from an adventure book you own, used when your story wants them.</span></button>
      </div>${back()}${skipLink()}`;
  }
  function packsHTML() {
    const list = packs();
    const C = window.SRDEngine && SRDEngine.content, off = C && C.listed ? C.listed().filter(x => x.private && !x.on) : [];
    let body;
    if (!list.length && off.length) body = `<p><b>Ready-made adventures are switched off.</b> They come from books you own and stay on this computer.</p>
      <div class="inline-group"><button class="primary" id="obPacksOn" onclick="Onboarding.packsOn()">Turn on my book packs</button><a class="header-link" href="rules.html#content" target="_blank">Choose which…</a></div>`;
    else if (!list.length) body = `<p class="muted">No ready-made adventures are loaded. An adventure module is a scene pack: see the README, or start with a new hero and world.</p>`;
    else body = `<div class="onboard-choices">${list.map(m => `<button class="onboard-choice" data-pack="${h(m.id)}" onclick="Onboarding.pickPack('${h(m.id)}')"><b>${h(m.title || m.id)}</b><span>${h(levels(m) || 'Scene pack')}</span></button>`).join('')}</div>`;
    return `<h2 class="onboard-title" id="onboardTitle">Play a ready-made adventure</h2>${body}
      <div class="inline-group" style="margin-top:10px"><button class="link-btn" onclick="Onboarding.open()">Back</button></div>`;
  }
  function heroHTML() {
    const st = read(), m = (window.SRDEngine && SRDEngine.MODULES || {})[st.pack] || {}, lv = Array.isArray(m.levels) ? m.levels[0] : 1;
    const mine = $('charClass') && $('charClass').value ? [`<button class="onboard-choice" onclick="Onboarding.useHero('')"><b>${h($('charName').value || 'Your hero')}</b><span>The hero on the sheet now: ${h($('charClass').value)} ${h(typeof charLevel === 'function' ? charLevel() : '')}</span></button>`] : [];
    const saved = savedHeroes().map(c => `<button class="onboard-choice" onclick="Onboarding.useHero('${h(c.id)}')"><b>${h(c.data.name || 'Saved hero')}</b><span>${h(c.data.className)} ${h(c.data.level || 1)}, saved</span></button>`);
    return `<h2 class="onboard-title" id="onboardTitle">${h(m.title || 'The adventure')}: who goes?</h2>
      <div class="onboard-choices"><button class="onboard-choice" id="obBuild" onclick="Onboarding.build(${lv})"><b>Make a new hero</b><span>Starts at level ${lv}, where ${h(m.title || 'this adventure')} begins.</span></button>${mine.concat(saved).join('')}</div>
      <div class="inline-group" style="margin-top:10px"><button class="link-btn" onclick="Onboarding.packs()">Back</button></div>`;
  }
  // Only a first visit gets the panel by itself: a sheet already in use without a class (a fight, foes, a log with more than
  // the welcome line, the map open, an older save) keeps its Play screen, and "Play without a class" (skip) says so for good.
  const playing = st => st.skip || (typeof S !== 'undefined' && (S.combat.active || S.enemies.length)) || (window.BattleMap && BattleMap.on && BattleMap.on()) ||
    [...(($('log') || {}).children || [])].slice(0, 3).some(e => !/^\s*👋 Welcome!/.test(e.textContent));   // the welcome line is first: the next ones say
  const skipLink = () => (hasHero() ? '' : `<div class="inline-group" style="margin-top:10px"><button class="link-btn muted" onclick="Onboarding.skip()">Play without a class for now</button></div>`);
  const back = () => (hasHero() ? `<div class="inline-group" style="margin-top:10px"><button class="link-btn" onclick="Onboarding.close()">Back to the game</button></div>` : '');

  // the panel replaces the log, the composer and both side columns (CSS: #tab-play.onboarding)
  function draw() {
    const el = $('onboard'), tab = $('tab-play'); if (!el || !tab) return;
    const st = read();
    const want = view || (!hasHero() && !playing(st) ? (st.step === 'packs' || st.step === 'hero' ? st.step : 'start') : null);
    tab.classList.toggle('onboarding', !!want);
    el.hidden = !want;
    if (!want) { el.innerHTML = ''; el.dataset.v = ''; return; }
    const html = want === 'packs' ? packsHTML() : want === 'hero' ? heroHTML() : startHTML();
    if (el.dataset.v !== html) { el.innerHTML = html; el.dataset.v = html; }
  }
  function show(v, focus) { view = v; draw(); if (focus) { const t = $('onboardTitle'); if (t) { t.tabIndex = -1; t.focus(); } } }

  // the last step of both journeys: the Adventure page does the rest (engine/adventure.js autoStart)
  function toAdventure(journey, pack) {
    write(null);
    try { localStorage.setItem('soloDndAutoStart', JSON.stringify(pack ? { journey, pack } : { journey })); } catch (e) { /* the Adventure page still opens */ }
    if (typeof saveNow === 'function') saveNow();
    Onboarding.go('engine.html');
  }
  async function build(opts, journey, pack) {
    write({ journey, step: 'build', pack });
    if (!window.Builder) return;
    Builder.open(opts);
  }
  // Builder.finish resolves true once the hero is on the sheet (and its level-up questions are answered)
  function hookBuilder() {
    if (!window.Builder || Builder.finish.onboard) return;
    const fin = Builder.finish, cl = Builder.close; let finishing = false;
    Builder.finish = async function () {
      finishing = true; let r;
      try { r = await fin.apply(this, arguments); } finally { finishing = false; }
      const st = read();
      if (r && st.step === 'build') toAdventure(st.journey, st.pack);
      return r;
    };
    Builder.finish.onboard = true;
    // the builder closed without a hero (✕): the journey stops here, so a later New Character does not jump to the Adventure page
    Builder.close = function () { if (!finishing && read().step === 'build') write(null); return cl.apply(this, arguments); };
  }

  window.Onboarding = {
    open() { show('start', true); },
    close() { view = null; write(null); draw(); },
    skip() { view = null; write({ skip: true }); draw(); const l = $('log'); if (l) l.focus(); },
    newHero() { view = null; build({}, 'new'); },
    packs() { write({ journey: 'pack', step: 'packs' }); show('packs', true); },
    packsOn() {
      const C = SRDEngine.content; if (!C || !C.listed) return;
      C.listed().filter(x => x.private).forEach(x => C.setEnabled(x.path, true));
      write({ journey: 'pack', step: 'packs' }); if (typeof saveNow === 'function') saveNow(); Onboarding.reload();
    },
    pickPack(id) { write({ journey: 'pack', step: 'hero', pack: id }); show('hero', true); },
    build(level) { const st = read(); view = null; build({ level }, 'pack', st.pack); },
    useHero(id) {
      const st = read();
      if (id && typeof playSavedCharacter === 'function' && !playSavedCharacter(id)) return;
      toAdventure('pack', st.pack);
    },
    draw,
    go: url => { location.href = url; },     // tests replace these two
    reload: () => location.reload()
  };
  // redrawn with the Play screen (a class picked by hand on the sheet also ends the first-visit panel)
  const o = window.renderRoster;
  if (typeof o === 'function') window.renderRoster = function () { const r = o.apply(this, arguments); try { draw(); } catch (e) { console.warn(e); } return r; };
  const start = () => { hookBuilder(); draw(); const l = $('log'); if (l && window.MutationObserver) new MutationObserver(() => { if (!view) draw(); }).observe(l, { childList: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
