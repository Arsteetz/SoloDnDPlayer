// =====================================================================
// SOLO FLOW BAR (🎲 Play, under the adventure log). README "Solo play flow".
// ---------------------------------------------------------------------
// The play loop of The Solo Adventurer's Toolbox 1 & 2 and The Dungeon Oracle as clicks, so the player narrates
// and the app rolls and logs:
//   🔮 Ask    a yes/no question with its odds, keywords, "Anything here?"
//   🎬 Scene  new scene (chaos check), random event, explore an area (TSAT2 6d12), a random encounter
//   🎲 Act    the usual out-of-combat checks for the character on screen, against a DC picked with one click
//             (Easy 10 / Medium 15 / Hard 20) or 🔮 Oracle: the total sets the odds of a Yes (TSAT2) and the oracle answers.
// The oracle and the tables are the 🔮 DM drawer's (solo/dm.js SoloDM.run): its results always go to the log here.
// The checks are the sheet's own quickRoll (advantage, conditions, Guidance...). Folding the bar is remembered
// (localStorage 'soloDndFlowUi', with the DC and the odds last picked).
// Without solo/dm.js (the solo tools left out) the 🔮 and 🎬 rows are not drawn; 🎲 Act still works.
// =====================================================================
(function () {
  'use strict';
  const KEY = 'soloDndFlowUi';
  const ui = Object.assign({ open: true, dc: 15, like: 'possible', area: 'room', tab: 'act', tips: true }, (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } })());
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(ui)); } catch (e) { /* the choice is just not remembered */ } };
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dm = () => (window.SoloDM && window.SoloDM.run ? window.SoloDM : null);
  const E = () => window.SRDEngine;
  const who = () => ($('charName') && $('charName').value.trim()) || 'You';
  // The out-of-combat actions players typed most, each with the skill the 2024 rules use for it.
  const ACTS = [
    ['👁️', 'Look around', 'perception'], ['🔍', 'Search', 'investigation'], ['🤫', 'Sneak', 'stealth'], ['💪', 'Force or climb', 'athletics'],
    ['🤸', 'Balance or tumble', 'acrobatics'], ['🗣️', 'Persuade', 'persuasion'], ['🧠', 'Read them', 'insight'], ['📚', 'Recall lore', 'history'], ['🌿', 'Track', 'survival']
  ];
  // The 2024 rules' difficulty names, with when to pick each (shown on the button and in its tooltip)
  const DCS = [
    [10, 'Easy', 'Most adventurers manage it with a bit of effort: force a stuck door, follow fresh tracks in mud, calm a nervous horse.'],
    [15, 'Medium', 'A real challenge without training or the right tools: pick a simple lock, climb a rough wall, talk a guard into a favor.'],
    [20, 'Hard', 'Only the skilled or lucky succeed: scale a slick cliff, recall obscure lore, sneak past an alert sentry.']
  ];
  const AREAS = [['room', 'Room'], ['passage', 'Passage'], ['wild', 'Wilderness']];

  function oops(err) { console.error('Solo flow:', err); if (typeof logMsg === 'function') logMsg(`⚠️ ${err.message || err}`); }

  // 🔮 Ask: the question, or a plain "Yes or no?" when the box is empty
  function ask() {
    const d = dm(); if (!d) return;
    const q = $('sfQ'); const text = (q && q.value.trim()) || 'Yes or no?';
    try { d.run(s => s.ask(text, ui.like)); if (q) q.value = ''; } catch (e) { oops(e); }
  }
  function solo(name, data) {
    const d = dm(); if (!d) return;
    try {
      d.run((s, ACT) => {
        if (name === 'kw') return s.keywords(2);
        if (name === 'notice') return s.notice();
        if (name === 'scene') { const w = d.world(); return s.sceneCheck({ title: `New scene${w.place ? ': ' + w.place : ''}` }); }
        if (name === 'event') return s.randomEvent({ env: d.world().env });
        if (name === 'explore') { const w = d.world(); return s.explore(ui.area, { env: w.env === 'wilderness' ? w.terrain : undefined }); }
        if (name === 'enc') return ACT.enc({ dataset: { v: (data && data.v) || 'random' } });
        return null;
      });
      if (name === 'enc') d.show('events');   // its Add to combat button is in the drawer
    } catch (e) { oops(e); }
  }
  // 🎲 Act: the check for the character on screen; the DC (or the oracle) decides what it means
  function act(i) {
    const a = ACTS[i]; if (!a || typeof quickRoll !== 'function') return;
    const [icon, label, skill] = a;
    try {
      const oracle = ui.dc === 'oracle' && dm();
      const total = quickRoll(SKILLS[skill], false, skill, oracle ? null : ui.dc);
      if (oracle) {
        dm().run(s => s.ask(`${who()}: ${label} (${NAMES[skill]} ${total}). Does it turn something up?`, s.likelihoodFromCheck(total)));
      } else {
        const ok = total >= ui.dc;
        logMsg(`${icon} **${who()}: ${label}** (${NAMES[skill]}) vs DC ${ui.dc}: ${ok ? '✅ **Success**' : '❌ **Failure**'} (${total < -50 ? 'automatic failure' : total})`);
      }
    } catch (e) { oops(e); }
    if (typeof saveData === 'function') saveData();
  }

  // ---------- UI-04: the composer ----------
  // Tabs: Act, Ask the oracle, Scene (the last two need solo/dm.js), Attacks, spells and items (#actionsBar, js/battle.js).
  const TABS = [['act', 'Act'], ['ask', 'Ask the oracle', true], ['scene', 'Scene', true], ['items', 'Attacks, spells and items']];
  const tabsShown = () => TABS.filter(t => !t[2] || dm());
  const tabNow = () => (tabsShown().some(t => t[0] === ui.tab) ? ui.tab : 'act');
  function actRow() {
    const bonus = k => { try { return skillTotal(k).total; } catch (e) { return 0; } };
    const prof = k => !!(typeof S !== 'undefined' && S.skills && S.skills[k]);
    // the proficient ones first, in gold (and the word "proficient" in the name: colour is not the only cue)
    const order = ACTS.map((a, i) => i).sort((x, y) => (prof(ACTS[y][2]) ? 1 : 0) - (prof(ACTS[x][2]) ? 1 : 0) || x - y);
    return order.map(i => { const [, label, k] = ACTS[i]; const b = bonus(k), p = prof(k);
      return `<button class="sf-act${p ? ' prof' : ''}" onclick="SoloFlow.act(${i})" aria-label="${h(label)}, ${h(NAMES[k])}, ${h(fmtMod(b))}${p ? ', proficient' : ''}" title="${h(NAMES[k])} check for the character on screen${p ? ' (proficient)' : ''}"><span class="sf-act-name">${h(label)}</span> <span class="muted">${h(NAMES[k])}</span><span class="sf-bonus">${h(fmtMod(b))}</span></button>`; }).join('');
  }
  // A11Y-09: a radio group, the picked one dark on gold
  function dcRow() {
    const opts = DCS.map(([v, l, tip]) => [v, `${l} ${v}`, `${l}, DC ${v}`, `${l} (DC ${v}, 2024 rules): ${tip}`]);
    if (dm()) opts.push(['oracle', 'Let the oracle decide', 'Let the oracle decide', 'No DC: the total sets the odds of a Yes and the oracle answers (TSAT2)']);
    const cur = opts.some(o => o[0] === ui.dc) ? ui.dc : 15;
    return opts.map(([v, text, name, tip]) => `<button role="radio" class="sf-dcb${v === cur ? ' active' : ''}" aria-checked="${v === cur}" tabindex="${v === cur ? 0 : -1}" data-dc="${v}" aria-label="${h(name)}" title="${h(tip)}" onclick="SoloFlow.dc(${typeof v === 'string' ? `'${v}'` : v})">${h(text)}</button>`).join('');
  }
  function panels(d) {
    const likes = d && E().solo.likeLabels ? E().solo.likeLabels(d.solo.settings.oracle) : [];
    const w = d ? d.world() : null;
    const out = [`<div id="sfPanel-act" role="tabpanel" aria-labelledby="sfTab-act"><div class="sf-row"><span class="muted" id="sfDcH">How hard is it?</span><span id="sfDc" class="sf-dc" role="radiogroup" aria-labelledby="sfDcH" onkeydown="SoloFlow.dcKeys(event)">${dcRow()}</span></div>
      <div id="sfActs" class="sf-acts">${actRow()}</div></div>`];
    if (d) out.push(`<div id="sfPanel-ask" role="tabpanel" aria-labelledby="sfTab-ask"><div class="sf-row"><input type="text" id="sfQ" aria-label="Your yes/no question" placeholder="A yes/no question… (Enter)" onkeydown="if(event.key==='Enter')SoloFlow.ask()">
        <select id="sfLike" aria-label="How likely is a Yes?" onchange="SoloFlow.like(this.value)" title="How likely is a Yes?">${likes.map(([k, l]) => `<option value="${h(k)}"${k === ui.like ? ' selected' : ''}>${h(l)}</option>`).join('')}</select>
        <button class="mini-btn primary" onclick="SoloFlow.ask()">Ask</button></div>
        <div class="sf-row"><button class="mini-btn" onclick="SoloFlow.solo('kw')" title="Two random words to read into what happens">Keywords</button><button class="mini-btn" onclick="SoloFlow.solo('notice')" title="TSAT2: is there something else here?">Anything here?</button></div></div>
      <div id="sfPanel-scene" role="tabpanel" aria-labelledby="sfTab-scene"><div class="sf-row"><button class="mini-btn" onclick="SoloFlow.solo('scene')" title="The chaos check: does the scene go as expected?">New scene</button><button class="mini-btn" onclick="SoloFlow.solo('event')" title="An event, an encounter or story seeds for where you are">Event</button>
        <select id="sfArea" aria-label="What you explore" onchange="SoloFlow.area(this.value)" title="What you explore (TSAT2 6d12)">${AREAS.map(([k, l]) => `<option value="${k}"${k === ui.area ? ' selected' : ''}>${l}</option>`).join('')}</select><button class="mini-btn" onclick="SoloFlow.solo('explore')" title="Monsters, clues, features, NPCs, treasure and events in one roll">Explore</button>
        <button class="mini-btn" onclick="SoloFlow.solo('enc')" title="A random encounter for your party's level and the terrain (Add to combat is in the DM tools drawer)">Encounter</button>
        <button class="mini-btn ghost" onclick="SoloDM.show('events')" title="Where you are: set it in DM tools (Events)">Where: ${h((w && (w.place || (w.env === 'wilderness' ? w.terrain : w.env))) || 'not set')}</button></div></div>`);
    return out.join('');
  }
  function showTab(name) {
    const now = tabsShown().some(t => t[0] === name) ? name : 'act';
    document.querySelectorAll('#sfTabs [role="tab"]').forEach(t => { const on = t.dataset.tab === now; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; t.classList.toggle('active', on); });
    tabsShown().forEach(([k]) => { const p = $('sfPanel-' + k) || (k === 'items' ? $('sfItems') : null); if (p) p.hidden = k !== now; });
  }
  function draw() {
    const el = $('soloFlow'), tabs = $('sfTabs'), body = $('sfBody'); if (!el || !tabs || !body) return;
    const d = dm();
    tabs.innerHTML = tabsShown().map(([k, l]) => `<button role="tab" id="sfTab-${k}" data-tab="${k}" aria-controls="${k === 'items' ? 'sfItems' : 'sfPanel-' + k}" aria-selected="false" tabindex="-1" onclick="SoloFlow.tab('${k}')">${h(l)}</button>`).join('');
    if (!tabs.dataset.keys) { tabs.dataset.keys = '1'; tabs.addEventListener('keydown', ev => ariaTabsKeys(ev, t => SoloFlow.tab(t.dataset.tab))); }
    body.innerHTML = panels(d);
    const acts = $('sfActs'); if (acts) acts.dataset.html = acts.innerHTML;   // so the next redraw only rewrites a real change (and keeps the focus)
    showTab(tabNow()); drawWho(); drawNext(); drawScene();
  }
  function drawWho() { const w = $('sfWho'); if (w) { const n = who() === 'You' ? 'you' : who(); if (w.textContent !== n) w.textContent = n; } }
  // the skill bonuses follow the character on screen (renderRollBar runs with every renderPlay)
  function redrawActs() {
    const a = $('sfActs'); if (!a) return draw();
    const html = actRow(); if (a.dataset.html !== html) { a.innerHTML = html; a.dataset.html = html; }
    drawWho(); drawNext(); fightTab();
  }
  // a fight on this screen (the classic screen) brings the Attacks tab forward once; the player can switch back
  let wasFight = false;
  function fightTab() { const on = !!(typeof S !== 'undefined' && S.combat && S.combat.active); if (on && !wasFight && tabNow() !== 'items') { ui.tab = 'items'; keep(); showTab('items'); } wasFight = on; }

  // ---------- NP-07: one line naming the next step ----------
  let campCache = null;
  function campaignOn() {
    if (campCache === null) { try { const g = JSON.parse(localStorage.getItem('soloDndEngineGame') || 'null'); campCache = !!(g && g.campaign); } catch (e) { campCache = false; } }
    return campCache;
  }
  window.addEventListener('storage', ev => { if (ev.key === 'soloDndEngineGame' || ev.key === null) { campCache = null; drawNext(); } });
  const link = (label, js) => `<button class="link-btn" onclick="${js}">${h(label)}</button>`;
  function nextStep() {
    if (typeof S !== 'undefined' && S.combat && S.combat.active) return '';
    if (!$('charClass') || !$('charClass').value) return `Make your hero: ${link('Start an adventure', 'Onboarding.open()')}`;
    if (!campaignOn()) return `Your hero is ready. ${link('Begin the adventure', 'SoloFlow.begin()')}`;
    // only the newest lines are read (this runs with every redraw; a long log is not walked)
    const log = $('log'); let last = log && log.lastElementChild;
    for (let i = 0, e = last; i < 2 && e; i++, e = e.previousElementSibling) if (/^\s*🏁\s*Combat over/.test(e.textContent)) return `Log a ${link('Milestone', "location.href='engine.html'")} or take a ${link('Long rest', 'partyLongRest()')}.`;
    const day = window.Journal ? String(Journal.today()) : null;
    let any = false, set = false;
    for (let e = last, k = 0; e && !set; e = e.previousElementSibling) {
      if (++k > 300) { any = set = true; break; }   // a long day under way: the scene is long set
      if (day && e.dataset.day && e.dataset.day !== day) { if (+e.dataset.day < +day) break; continue; }
      if (day && !e.dataset.day) break;   // older lines from before the journal
      any = true; set = e.dataset.kind === 'story' || /New scene/.test(e.textContent);
    }
    if (!any || (dm() && !set)) return dm()
      ? `Set the scene: write where you are below the log, then press ${link('New scene', "SoloFlow.tab('scene')")}.` : 'Set the scene: write where you are below the log.';
    return dm() ? `Not sure what happens? ${link('Ask the oracle', "SoloFlow.tab('ask')")} a yes/no question, or ${link('Act', "SoloFlow.tab('act')")} below.` : `Roll a check with ${link('Act', "SoloFlow.tab('act')")} below.`;
  }
  function drawNext() {
    const el = $('sfNext'); if (!el) return;
    const t = ui.tips === false ? '' : nextStep();
    const html = t ? `<div class="sf-next"><b>Next step:</b> <span>${t}</span><span class="spacer"></span><button class="link-btn muted" onclick="SoloFlow.tips(false)">Hide tips</button></div>` : '';
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }

  // ---------- UI-04: the scene panel (right column) ----------
  function drawScene() {
    const el = $('scenePanel'); if (!el) return;
    const d = dm(); let html;
    if (!d) html = `<h2 class="scene-title" id="sceneTitle">The scene</h2><p class="muted">The solo tools (solo/dm.js) are not loaded.</p>`;
    else {
      const w = d.world(), sc = d.scene ? d.scene() : { threads: [], chaos: 3 };
      const cap = x => String(x || '').replace(/^./, c => c.toUpperCase());
      const rows = [['Where', cap(w.env)], w.env === 'wilderness' ? ['Terrain', cap(w.terrain)] : null, ['Time', `Day ${w.day}, ${w.time}`], ['Season', cap(w.season)], ['Chaos', `${sc.chaos} in 10`]].filter(Boolean);
      html = `<h2 class="scene-title" id="sceneTitle">${h(w.place || 'Where are you?')}</h2>
        <dl class="scene-facts">${rows.map(([k, v]) => `<dt>${k}${k === 'Chaos' && typeof Glossary !== 'undefined' ? ' ' + Glossary.btn('chaos') : ''}</dt><dd>${h(v)}</dd>`).join('')}</dl>
        <button class="link-btn" onclick="SoloDM.show('events')">Change the scene</button>
        <h3 class="section-label">Open threads</h3>
        <ul class="scene-threads">${sc.threads.map(t => `<li>${h(t.name)}${t.kind && t.kind !== 'quest' ? ` <span class="muted">${h(t.kind)}</span>` : ''}</li>`).join('') || '<li class="muted">None yet.</li>'}</ul>
        <input type="text" id="sceneThreadIn" class="scene-add" placeholder="Add a thread" aria-label="Add a thread (Enter)" onkeydown="if(event.key==='Enter')SoloFlow.addThread(this.value)">`;
    }
    if (el.dataset.html !== html) { const typed = $('sceneThreadIn') && document.activeElement === $('sceneThreadIn'); el.innerHTML = html; el.dataset.html = html; if (typed && $('sceneThreadIn')) $('sceneThreadIn').focus(); }
  }

  window.SoloFlow = {
    ask, solo, act, draw, drawScene, drawNext,
    dc(v) { ui.dc = v === 'oracle' ? 'oracle' : parseInt(v) || 15; keep(); const el = $('sfDc'); if (el) { const f = el.contains(document.activeElement); el.innerHTML = dcRow(); if (f) { const c = el.querySelector('[aria-checked="true"]'); if (c) c.focus(); } } },
    dcKeys(ev) {
      const bs = [...ev.currentTarget.querySelectorAll('[role="radio"]')], i = bs.indexOf(document.activeElement); if (i < 0) return;
      const k = ev.key, j = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % bs.length : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + bs.length) % bs.length : -1;
      if (j < 0) return; ev.preventDefault(); ev.stopPropagation(); const v = bs[j].dataset.dc; SoloFlow.dc(v === 'oracle' ? v : parseInt(v));
    },
    like(v) { ui.like = v; keep(); },
    area(v) { ui.area = v; keep(); },
    fold(open) { ui.open = !!open; keep(); },   // the old folding bar; kept so older callers still work
    tab(k) { ui.tab = k; keep(); showTab(k); },
    tips(on) { ui.tips = !!on; keep(); drawNext(); },
    // "Write what happens next": the player's own line, as story (js/journal.js)
    write() {
      const box = $('storyIn'), t = box && box.value.trim(); if (!t) return;
      const div = document.createElement('div'); div.className = 'log-entry'; div.innerHTML = esc(t).replace(/\n/g, '<br>');
      if (window.Journal) Journal.tag(div, 'story');
      const l = $('log'); l.appendChild(div); l.scrollTop = l.scrollHeight; box.value = '';
      if (typeof saveData === 'function') saveData(); drawNext();
    },
    addThread(name) { const d = dm(), n = String(name || '').trim(); if (!d || !n) return; try { d.solo.thread('quest', n, ''); } catch (e) { oops(e); } drawScene(); const i = $('sceneThreadIn'); if (i) { i.value = ''; i.focus(); } },
    // NP-03/NP-07: the Adventure page adds the party and starts Free play, then comes back here (engine/adventure.js autoStart)
    begin() { try { localStorage.setItem('soloDndAutoStart', JSON.stringify({ journey: 'begin' })); } catch (e) { /* the Adventure page still opens */ } if (typeof saveNow === 'function') saveNow(); location.href = 'engine.html'; },
    ACTS
  };
  const o = window.renderRollBar;
  if (typeof o === 'function') window.renderRollBar = function () { const r = o.apply(this, arguments); try { redrawActs(); } catch (e) { console.warn(e); } return r; };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', draw); else draw();
})();
