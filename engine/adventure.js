// =====================================================================
// ADVENTURE TAB (engine.html): runs the Free play campaign on top of the
// Encounter Table. Like the rest of the page, every button only builds an
// action and calls run(action).
//
// Other scripts (e.g. solo play tools) can add their own boxes to this tab:
//   SRDEngine.adventurePanels.push({ id, title, render(ctx, game) { return html } })
// ctx is game.context(). Buttons in that HTML can call run({...}).
// Imported module JSON is kept in this browser under 'soloDndModules'.
//
// Layout (README "Solo play flow"): ▶ Free play start (before a campaign runs: + My party, the 🌍 World picker of
// engine/setting-ui.js), ⭐ Milestones (the player logs them; a milestone action), 🎒 Scene packs (a module's fights,
// played on 🎲 Play wherever the party is, and its sites, run the Dungeon Oracle way, with ⬆️ Module to load one),
// 📍 Where you are (the scene: its fights, checks, treasure, people, exits, rests), the panels, the journal, and a
// folded 🔁 Start over. Modules are not played as scripts (no quests, clues, flags, chapters or scripted exits).
// =====================================================================
const MODS_KEY = 'soloDndModules';
SRDEngine.adventurePanels = SRDEngine.adventurePanels || [];
let leftTab = 'adventure';

(function loadSavedModules() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(MODS_KEY) || '[]'); } catch (e) { /* ignore */ }
  list.forEach(p => { try { SRDEngine.registerModule(p); } catch (e) { console.warn('Saved module skipped:', e.message); } });
})();

function setLeftTab(t) {
  leftTab = t;
  document.querySelectorAll('[data-left-tab]').forEach(b => b.classList.toggle('active', b.dataset.leftTab === t));
  $('advPane').style.display = t === 'adventure' ? '' : 'none';
  if (t === 'adventure') renderAdventure();
}

function importModule(e) {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const pack = JSON.parse(ev.target.result);
      const v = SRDEngine.registerModule(pack);
      let list = []; try { list = JSON.parse(localStorage.getItem(MODS_KEY) || '[]'); } catch (x) { /* ignore */ }
      list = list.filter(p => p.id !== pack.id).concat([pack]);
      localStorage.setItem(MODS_KEY, JSON.stringify(list));
      logLine({ type: 'note', text: `📚 Module loaded: ${pack.title || pack.id}${v.warnings.length ? ` (${v.warnings.length} warnings: ${v.warnings.join('; ')})` : ''}` });
      renderAdventure();
    } catch (err) { alert('That module has problems:\n' + err.message); }
    e.target.value = '';
  };
  r.readAsText(f);
}

function startCampaign(sure) {
  if (!game.party().length) { alert('Add your party first (+ My party).'); return; }
  if (game.view().campaign && sure !== true) { askStartOver(); return; }
  run({ type: 'loadModule', module: 'sandbox' });
}
// Start a new Free play over a running campaign: asked in the page's own dialog (A11Y-12), with a backup offered.
function askStartOver() {
  engDialog('Start a new Free play?', `<p>A new Free play replaces this campaign's progress: milestones, places, the campaign journal and scene-pack progress. Your characters stay on the character sheet.</p>
    <div class="dlg-btns"><button onclick="exportGame()">Download this campaign</button><button class="btn-danger-solid" data-close onclick="startCampaign(true)">Start a new Free play</button><button data-close autofocus>Keep this campaign</button></div>`);
}

// + My party (no party yet) or ↻ Party: adds the sheet's party members the campaign does not have yet and refreshes the others (engine/table.js addMyCharacter).
const partyBtn = (first, cls) => first ? '<button class="primary" onclick="addMyCharacter()" title="Adds your party (1-4 characters) from the character sheet">+ My party</button>'
  : `<button class="${cls || ''}" onclick="addMyCharacter()" title="Adds party members made on the character sheet since, and refreshes the others from their sheets">↻ Party from sheet</button>`;
// NP-03: the classed characters on the character sheet ('soloDndParty', or the single 'soloDndSave'), for "Begin adventure with …".
function sheetHeroes(all) {
  let party = null, single = null;
  try { party = JSON.parse(localStorage.getItem('soloDndParty') || 'null'); } catch (e) { /* ignore */ }
  try { single = JSON.parse(localStorage.getItem('soloDndSave') || 'null'); } catch (e) { /* ignore */ }
  const list = party && Array.isArray(party.members) && party.members.length ? party.members.map(m => m && m.data) : single ? [single] : [];
  return list.filter(d => d && (all || d.className)).map(d => String(d.name || '').trim() || 'your hero');
}
const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
// One click: the sheet's party joins the campaign and Free play starts (addMyCharacter + startCampaign, as the two buttons did).
function beginAdventure() {
  if (!game.party().length) addMyCharacter();
  if (!game.party().length) return false;
  if (!game.view().campaign) window.startCampaign();
  return !!game.view().campaign;
}
// "Make a character first": the character sheet opens on the Character tab with the builder (js/main.js reads soloDndOpenBuilder).
function makeCharacterFirst() { try { localStorage.setItem('soloDndOpenBuilder', '1'); } catch (e) { /* the tab still opens */ } openSheetTab('character'); location.href = 'index.html'; }
const MOD_BTN = '<label class="mini-btn header-link" style="cursor:pointer;flex:0 0 auto" title="Load a module pack (.json): it becomes a scene pack">⬆️ Module<input type="file" accept=".json" style="display:none" onchange="importModule(event)"></label>';
const att = a => ({ friendly: '🙂', indifferent: '😐', hostile: '😠' }[a] || '');
const J = o => esc(JSON.stringify(o));

function renderAdventure() {
  if (!$('advPane')) return;
  const ctx = game.context() || {};
  drawTravel(ctx);   // the right column shows on both left tabs
  if (leftTab !== 'adventure') return;
  // Free play's start row. modPick (always 'sandbox') is where engine/setting-ui.js puts its 🌍 World picker and reads the module.
  // NP-03: before a campaign runs and before the party joined it, one button does both (or, with no character yet, sends you to make one)
  const heroes = !ctx.scene && !game.party().length ? sheetHeroes() : [];
  const begin = ctx.scene || game.party().length ? '' : heroes.length
    ? `<button class="primary adv-begin" id="beginAdventure" onclick="beginAdventure()" title="Adds your party from the character sheet and starts Free play">Begin adventure with ${esc(andList(heroes))}</button>`
    : `<button class="primary adv-begin" id="beginAdventure" onclick="makeCharacterFirst()" title="Opens the character sheet with the character builder">Make a character first</button>`;
  const start = `<div class="sub-card">${begin}<div class="inline-group"${begin ? ' style="margin-top:8px"' : ''}>
      <input type="hidden" id="modPick" value="sandbox">
      ${!begin ? partyBtn(!game.party().length) : !heroes.length && sheetHeroes(true).length ? '<button onclick="addMyCharacter()" title="Adds the character on the sheet as it is, with no class yet">+ My party as it is</button>' : ''}
      ${begin ? '' : `<button class="${ctx.scene || !game.party().length ? '' : 'primary'}" onclick="startCampaign()" title="${ctx.scene ? 'Starts a new Free play campaign: replaces this one' : 'Starts the campaign: milestones, scene packs and the solo tools keep it'}">${ctx.scene ? 'Start a new Free play' : 'Start Free play'}</button>`}
    </div><div class="muted" style="font-size:.78rem;margin-top:4px">Your party stays the same (1 to 4 characters). <b>Free play</b> ${Glossary.btn('free')} is the solo way: milestones, scene packs and the solo tools.${ctx.scene ? '' : ' Logging the first milestone or using a scene pack starts it too.'}</div></div>`;
  // ---- UI-07: left the campaign (facts, milestones, party, start over); centre the scene packs and where you are; right Travel ----
  const cols = (side, centre) => { $('advPane').innerHTML = `<div class="adv-side">${side}</div><div class="adv-centre">${centre}</div>`; };
  if (!ctx.scene) { cols(start + milestoneHtml(ctx) + (game.party().length ? againHtml('') : ''), scenePacksHtml(ctx) + panelsHtml(ctx) + journalHtml(ctx)); return; }
  const s = ctx.scene;
  const busy = game.view().combat.active;
  const area = packAreaOf(ctx);
  const h = [];
  h.push(`<h2 class="adv-h adv-h2"><span aria-hidden="true">📍</span> Where you are</h2>`);   // level, day and time: the campaign facts in the left column
  h.push(`<div class="sub-card adv-scene"><div class="adv-title">📍 ${esc(s.title)}${s.page ? ` <span class="muted">p.${s.page}</span>` : ''}${area ? ` <span class="chip" title="From the scene pack ${esc(area.title)}">🏚️ ${esc(area.title)}</span>` : s.generated ? ' <span class="chip">made in play</span>' : ''}</div>
    <div>${esc(s.summary || '')}</div>
    ${s.environment || (s.tags || []).length ? `<div class="muted" style="font-size:.78rem">${esc([s.environment].concat(s.tags || []).filter(Boolean).join(' · '))}</div>` : ''}
    ${s.features ? `<ul class="adv-list">${[].concat(s.features).map(f => `<li>${esc(typeof f === 'string' ? f : f.text || f.name)}</li>`).join('')}</ul>` : ''}
    ${s.dmNotes ? `<details><summary class="muted">DM notes</summary><div style="font-size:.82rem">${esc(s.dmNotes)}</div></details>` : ''}
    ${area ? `<div class="act-row" style="margin-top:6px">${dungeonButtons(area, busy)}</div>` : ''}</div>`);
  if (ctx.encounters.length) h.push(`<h3 class="adv-h"><span aria-hidden="true">⚔️</span> Encounters</h3><ul class="adv-enc-list">` + ctx.encounters.map(e => `<li class="adv-row"><span><h4 class="adv-enc-name">${esc(e.title)}</h4> <span class="muted">${esc(e.creatures)}${e.difficulty ? ` · ${esc(e.difficulty)}` : ''}</span>${e.note ? `<br><span class="muted">${esc(e.note)}</span>` : ''}</span>
      ${e.status === 'ready' || e.status === 'lost' ? `${e.status === 'lost' ? '<span class="chip chip-bad">lost</span>' : ''}<button class="act-btn primary" ${busy ? 'disabled' : ''} aria-label="Fight ${esc(e.title)}" title="Rolls Initiative and plays the fight on 🎲 Play" onclick='fightOnPlay(${J(e.id)})'>Fight</button><button class="act-btn" ${busy ? 'disabled' : ''} aria-label="Ambush ${esc(e.title)}" title="You catch them unaware: they are surprised. The fight is played on 🎲 Play" onclick='fightOnPlay(${J(e.id)},"enemy")'>Ambush</button><button class="act-btn ghost" aria-label="Avoid ${esc(e.title)}" onclick='run({type:"avoidEncounter",encounter:${J(e.id)}})' title="Sneaked past or talked down">Avoid</button>` : `<span class="chip">${esc(e.status)}</span>`}</li>`).join('') + '</ul>');
  if (ctx.checks.length) h.push(`<h3 class="adv-h"><span aria-hidden="true">🎲</span> Checks</h3>` + ctx.checks.map(k => `<div class="adv-row"><span>${esc(k.label || k.id)} <span class="muted">${esc(k.skill || k.ability || '')}${k.dc ? ` DC ${k.dc}` : ''}</span></span>
      ${k.result ? `<span class="chip ${k.result === 'success' ? 'chip-good' : 'chip-bad'}">${k.result}</span>` : `<button class="act-btn" ${busy ? 'disabled' : ''} onclick='run({type:"sceneCheck",check:${J(k.id)}})' title="The best party member rolls">Roll</button>`}</div>`).join(''));
  if (ctx.treasure && ctx.treasure.length) h.push(`<h3 class="adv-h"><span aria-hidden="true">💰</span> Treasure</h3><ul class="adv-list">${ctx.treasure.map(t => `<li>${esc(t.text || t)}${t.takeable ? (t.taken ? ' <span class="chip">taken</span>' : t.available === false ? ' <span class="chip" title="Succeed at the check first">🔒 after the check</span>' : ` <button class="mini-btn" title="Adds it to the party purse and items (and to the character sheet)" onclick="run({type:'takeTreasure',index:${t.index}})">💰 Take</button>`) : ''}</li>`).join('')}</ul>`);
  if (ctx.npcs.length) h.push(`<h3 class="adv-h"><span aria-hidden="true">🧑</span> People here</h3>` + ctx.npcs.map(n => `<div class="adv-row"><span>${att(n.attitude)} <b>${esc(n.name)}</b> <span class="muted">${esc(n.role || '')}</span>${(n.knows || []).length ? `<details><summary class="muted">knows</summary><ul class="adv-list">${n.knows.map(k => `<li>${esc(k)}</li>`).join('')}</ul></details>` : ''}</span>
      <select class="act-btn" style="width:auto" onchange='run({type:"attitude",npc:${J(n.id)},attitude:this.value})'>${['friendly', 'indifferent', 'hostile'].map(a => `<option ${a === n.attitude ? 'selected' : ''}>${a}</option>`).join('')}</select></div>`).join(''));
  // the ways on from a place made in play (addScene links); a scene pack area or the open start has none: no empty "Go" row
  if (ctx.exits.length) h.push(`<h3 class="adv-h"><span aria-hidden="true">🧭</span> Go</h3><div class="act-row">${ctx.exits.map(x => `<button class="act-btn" ${busy ? 'disabled' : ''} title="${esc(x.hours ? x.hours + ' h travel' : '')}" onclick='run({type:"goTo",scene:${J(x.scene)}})'>${x.visited ? '' : '✨ '}${esc(x.title)}${x.hours ? ` (${x.hours}h)` : ''}</button>`).join('')}</div>`);
  h.push(`<div class="act-row" style="margin-top:6px">
      <button class="act-btn" ${busy ? 'disabled' : ''} onclick="partyRest('short')">🏕️ Short rest (party)</button>
      <button class="act-btn" ${busy ? 'disabled' : ''} onclick="run({type:'longRest'})">⛺ Long rest (party)</button>
      <button class="act-btn" onclick="passTime()">🕰️ Pass time</button></div>`);
  if ((ctx.prisoners || []).length) h.push(`<h3 class="adv-h"><span aria-hidden="true">⛓️</span> Prisoners</h3><div class="muted" style="font-size:.84rem">${ctx.prisoners.map(p => esc(p.name)).join(', ')}</div>`);
  const pcs = g2().filter(c => c.kind === 'pc');
  // ↻ Party brings a member added on the sheet since the campaign started (the bridge only keeps existing members in step);
  // it lived on the old fight table's tab (removed December 2026), so it stays here.
  const party = (`<h2 class="adv-h adv-h2"><span aria-hidden="true">👥</span> Party here</h2><div class="act-row">${pcs.length > 1 ? pcs.map(p => `<button class="act-btn ${p.away ? 'ghost' : ''}" title="${p.away ? 'Away: click to bring back' : 'Click to send away (split the party)'}" onclick='run({type:"setAway",id:${J(p.id)},away:${J(!p.away)}})'>${p.away ? '🚶 ' : ''}${esc(p.name)}${p.away ? ' (away)' : ''}</button>`).join('') : ''}${partyBtn(false, 'act-btn ghost')}</div>`);
  // starting over (a new Free play campaign) stays at hand, folded
  cols(factsHtml(ctx) + milestoneHtml(ctx) + party + againHtml(start), scenePacksHtml(ctx) + h.join('') + panelsHtml(ctx) + journalHtml(ctx));
}
// The campaign facts at the top of the left column: party level, in-game day and time.
function partyLevel(ctx) { return Math.max(ctx.level || 1, ...game.party().map(p => p.level || 1)); }   // the party as it is (the campaign records the level it started at)
function factsHtml(ctx) {
  return `<div class="adv-facts"><h2 class="adv-camp">Free play ${Glossary.btn('free')}</h2><p class="muted adv-camp-sub">Your story, with scene packs to draw on</p>
    <dl class="adv-fact-row"><div><dt>Party level</dt><dd>${partyLevel(ctx)}</dd></div><div><dt>In-game day</dt><dd>${ctx.day}</dd></div><div><dt>Time</dt><dd>${String(ctx.hour).padStart(2, '0')}:00</dd></div></dl></div>`;
}

// The folded Start over box (NP-04): a new Free play, and Erase this campaign… (engine/table.js eraseCampaign, an app dialog).
function againHtml(start) {
  return `<details class="sub-card adv-again" ${window.__againOpen ? 'open' : ''} ontoggle="window.__againOpen=this.open"><summary class="muted">Start over</summary>${start}
    <div class="inline-group" style="margin-top:8px"><button class="ghost" id="eraseCampaignBtn" style="flex:0 0 auto" onclick="eraseCampaign()" title="Deletes this campaign on this page (your characters stay on the sheet). Asks first and offers a backup.">Erase this campaign…</button></div></details>`;
}
// ---- ⭐ Milestones (README "Solo play flow"): the player says when one is reached and what it was ----
function milestoneHtml(ctx) {
  const list = (ctx.milestoneLog || []).slice().reverse();
  const plv = partyLevel(ctx);
  return `<h2 class="adv-h adv-h2" id="msHead">Milestone reached? ${Glossary.btn('milestone')}</h2><div class="sub-card adv-milestones">
    <label class="field-label" for="msText">What did the party do?</label>
    <div class="inline-group"><input type="text" id="msText" placeholder="Saved the miller, cleared the crypt…" onkeydown="if(event.key==='Enter')milestoneReached()">
      <button class="primary" style="flex:0 0 auto" onclick="milestoneReached()" title="Logs the milestone in the campaign, the journal and the sheet's adventure log">Mark it</button></div>
    <label class="adv-ms-level" title="Raise the party one level with this milestone (Max HP here; each sheet then makes its level-up choices)"><input type="checkbox" id="msLevel"${plv >= 20 ? ' disabled' : ''}> Level up with it${plv < 20 ? ` (to ${plv + 1})` : ''}</label>
    ${list.length ? `<ul class="adv-ms-list" aria-label="Past milestones">${list.map(m => `<li><span class="adv-ms-star" aria-hidden="true">★</span><span><span class="adv-ms-text">${esc(m.text)}</span><span class="muted adv-ms-sub">${[m.day ? `Day ${m.day}` : '', m.levelUp ? `Up to level ${m.level}` : ''].filter(Boolean).join('. ')}</span></span></li>`).join('')}</ul>` : `<div class="muted" style="font-size:.8rem;margin-top:4px">${ctx.scene ? 'None yet.' : 'None yet. The first one starts Free play if no campaign is running.'}</div>`}</div>`;
}
// A campaign to keep things in: Free play (with the world picked above) when none is running.
function ensureCampaign() {
  if (game.view().campaign) return true;
  if (!game.party().length) { alert('Add your party first (+ My party).'); return false; }
  startCampaign();
  return !!game.view().campaign;
}
function milestoneReached() {
  const t = ($('msText') || {}).value; const text = String(t || '').trim();
  if (!text) { if ($('msText')) $('msText').focus(); return; }
  const up = !!($('msLevel') || {}).checked;
  if (!ensureCampaign()) return;
  const r = run({ type: 'milestone', text, levelUp: up });
  if (r && r.ok && $('msText')) $('msText').value = '';
}

// ---- 🎒 Scene packs: a module's ready-made fights and sites, used when the player wants them ----
function packAreaOf(ctx) {
  const id = ctx.scene && ctx.scene.id;
  return id ? (ctx.packSites || []).find(x => x.areas.some(a => a.id === id)) || null : null;
}
function dungeonButtons(site, busy) {
  const left = site.areas.filter(a => !a.visited).length;
  return `<button class="act-btn primary" ${busy || !left ? 'disabled' : ''} title="Dungeon Oracle: a random area you have not seen (the boss area last); its features may change and monsters may have moved" onclick='run({type:"soloNextArea",chapter:${J(site.chapter)}})'>🗺️ Next area</button><span class="muted" style="font-size:.8rem">${left ? `${left} of ${site.areas.length} areas left` : 'every area visited'}</span>${site.from ? `<button class="act-btn ghost" ${busy ? 'disabled' : ''} title="Back to where you were before you went in" onclick='run({type:"goTo",scene:${J(site.from)},force:true})'>🚪 Leave</button>` : ''}`;
}
function rating(creatures) { const r = rateFight(creatures); return r ? r.rating : null; }
// { rating: 'Low' | 'Moderate' | 'High' | 'Beyond High', xp } for the party as it is, or null (no party, or a creature the rules don't know)
function rateFight(creatures) {
  try {
    const pcs = game.party().filter(p => !p.dead); const R = SRDEngine.rules;
    const crs = creatures.flatMap(cr => { const m = SRDEngine.lookupMonster(cr.ref); return m ? Array(cr.count || 1).fill(m.cr) : []; });
    return pcs.length && crs.length && R.encounterDifficulty ? R.encounterDifficulty(pcs.map(p => p.level || 1), crs) : null;
  } catch (e) { return null; }
}
const RATING_ORDER = { Low: 0, Moderate: 1, High: 2, 'Beyond High': 3 };
// The difficulty as a word with a color (the word carries it: WCAG 1.4.1)
const diffHtml = r => r ? `<span class="adv-diff diff-${RATING_ORDER[r] ?? 9}">${esc(r)} <span class="adv-diff-sub">difficulty</span></span>` : '';
// NP-01: switches on every book pack listed in modules/packs.js (the Rules Browser's 🔒 Book packs switches) and reloads,
// so the packs load with the page.
function turnOnBookPacks() {
  const C = SRDEngine.content; if (!C || !C.listed) return;
  C.listed().filter(x => x.private).forEach(x => C.setEnabled(x.path, true));
  turnOnBookPacks.reload();
}
turnOnBookPacks.reload = () => location.reload();   // a test replaces this
function scenePacksHtml(ctx) {
  const packs = Object.values(SRDEngine.MODULES).filter(m => m.id !== 'sandbox' && (m.scenes || []).some(sc => (sc.encounters || []).length));
  const head = `<h2 class="adv-h adv-h2"><span aria-hidden="true">🎒</span> Scene packs ${Glossary.btn('pack')}</h2>`;
  if (!packs.length || !SRDEngine.scenePack) {
    // NP-01: book packs that are on disk but switched off (engine/content.js) are why the list is empty on a fresh browser
    const C = SRDEngine.content, off = C && C.listed ? C.listed().filter(x => x.private && !x.on) : [];
    if (off.length) return head + `<div class="sub-card adv-packs-off"><p style="margin-bottom:8px"><b>Ready-made adventures are switched off.</b> They come from books you own and stay on this computer.</p>
      <div class="inline-group"><button class="primary" style="flex:0 0 auto" id="packsOnBtn" onclick="turnOnBookPacks()">Turn on my book packs</button><a class="header-link" style="flex:0 0 auto" href="rules.html#content" target="_blank" title="The Rules Browser's Content tab: switch packs on one by one">Choose which…</a></div></div>`;
    return head + `<div class="sub-card muted" style="font-size:.82rem">No scene packs loaded. An adventure module is a scene pack: load one with ⬆️ Module or list it in modules/packs.js. ${MOD_BTN}</div>`;
  }
  const id = packs.some(m => m.id === window.__packPick) ? window.__packPick : packs[0].id;
  const sp = SRDEngine.scenePack(SRDEngine.MODULES[id]);
  const busy = game.view().combat.active;
  const mine = ctx.packSites || [];
  const fights = {};   // the last result of each of this pack's fights in the running campaign
  try { const c = game.view().campaign || {}; Object.entries(c.adhoc || {}).forEach(([k, d]) => { if (d && d.packRef) fights[d.packRef] = c.encounters[k] || null; }); } catch (e) { /* no campaign */ }
  const chip = st => (st === 'defeated' ? '<span class="chip chip-good">won</span>' : st === 'lost' ? '<span class="chip chip-bad">lost</span>' : st === 'avoided' ? '<span class="chip">avoided</span>' : st === 'active' ? '<span class="chip">under way</span>' : '');
  const foes = e => e.creatures.reduce((a, cr) => a + (cr.count || 1), 0);
  const encRow = e => { const r = e.rate, n = foes(e); const st = fights[`${sp.id}:${e.id}`]; const off = busy || st === 'active' ? 'disabled' : '';
    return `<li class="adv-row adv-enc"><span><h4 class="adv-enc-name">${esc(e.title)}</h4><span class="muted">${esc(e.creatures.map(cr => `${cr.count}× ${cr.name || (SRDEngine.lookupMonster(cr.ref) || {}).name || cr.ref}`).join(', '))}${e.difficulty ? ` · ${esc(e.difficulty)}` : ''}${e.page ? ` · p.${e.page}` : ''}</span></span>
      ${r ? `<span class="adv-xp">${String(r.xp).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} XP<span class="muted">${n} ${n === 1 ? 'foe' : 'foes'}</span></span>` : ''}${diffHtml(r && r.rating)}${chip(st)}
      <button class="act-btn" ${off} aria-label="Ambush ${esc(e.title)}" title="You catch them unaware: they are surprised" onclick='packFightAsk(${J(sp.id)},${J(e.id)},"enemy")'>Ambush</button><button class="act-btn primary" ${off} aria-label="Fight ${esc(e.title)}" title="Rolls Initiative and plays this fight on 🎲 Play, wherever you are in your story" onclick='packFightAsk(${J(sp.id)},${J(e.id)})'>Fight</button></li>`; };
  // NP-06: the pack's Start here site for the party's level (an optional startHere field in the pack, modules/PACKS.md)
  const plv = partyLevel(ctx);
  const starts = [].concat(SRDEngine.MODULES[id].startHere || []).filter(x => x && x.site && (x.level || 1) <= plv).sort((a, b) => (b.level || 1) - (a.level || 1));
  const startKey = starts.length ? starts[0].site : null;
  const siteRow = site => { const got = mine.find(x => x.chapter === `pack:${sp.id}:${site.key}`);
    const seen = got ? got.areas.filter(a => a.visited).length : 0, all = got ? got.areas.length : site.scenes.length;
    return `<li class="adv-site ${got ? 'mine' : ''}"><h4 class="adv-site-name">${esc(site.title)}${site.key === startKey ? ' <span class="chip adv-start">⭐ Start here</span>' : ''}</h4>
      <div class="muted adv-site-sub">${got ? `In your campaign. ${seen} of ${all} areas visited` : `${all} areas · ${site.encounters} fight${site.encounters === 1 ? '' : 's'}${site.boss.length ? ' · the boss area comes last' : ''}`}</div>
      ${got ? `<div class="adv-progress" aria-hidden="true"><span style="width:${all ? Math.round(seen * 100 / all) : 0}%"></span></div>` : ''}
      ${got ? `<div class="act-row">${dungeonButtons(got, busy)}</div>` : `<button class="act-btn" ${busy ? 'disabled' : ''} aria-label="Run ${esc(site.title)} as a dungeon" title="Adds this site's areas to your campaign and takes you to its first area; then 🗺️ Next area plays it the Dungeon Oracle way" onclick='packDungeon(${J(sp.id)},${J(site.key)})'>🏚️ Run as dungeon</button>`}</li>`; };
  // NP-06: each group sorted Low → Moderate → High; the fights too strong for the party now are folded away at the end
  let list = '', tooStrong = [];
  if (window.__packFightsOpen) {
    const bySite = {}; sp.encounters.forEach(e => { const x = Object.assign({}, e, { rate: rateFight(e.creatures) }); if (x.rate && x.rate.rating === 'Beyond High') tooStrong.push(x); else (bySite[e.site || ''] = bySite[e.site || ''] || []).push(x); });
    const order = x => x.rate ? RATING_ORDER[x.rate.rating] : 1.5;   // unrated (a creature the rules don't know) between Moderate and High
    const groups = sp.sites.map(s => [s.title, bySite[s.key] || []]).concat(bySite[''] ? [['Elsewhere', bySite['']]] : []).filter(([, l]) => l.length);
    list = groups.map(([t, l]) => `<h3 class="adv-group">${esc(t)}</h3><ul class="adv-enc-list">${l.sort((a, b) => order(a) - order(b)).map(encRow).join('')}</ul>`).join('')
      + (tooStrong.length ? `<details class="adv-too-strong" ${window.__tooStrongOpen ? 'open' : ''} ontoggle="window.__tooStrongOpen=this.open"><summary>Too dangerous for your party now (${tooStrong.length})</summary><ul class="adv-enc-list">${tooStrong.map(encRow).join('')}</ul></details>` : '');
  }
  return head + `<div class="sub-card adv-packs">
    <div class="inline-group"><select id="packPick" aria-label="Scene pack" style="width:auto" onchange="window.__packPick=this.value;renderAdventure()">${packs.map(m => `<option value="${esc(m.id)}" ${m.id === id ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}</select>
      <span class="muted" style="font-size:.78rem">Ready-made fights and places. Use any of them, any time, when your story wants them.</span>${MOD_BTN}</div>
    <details class="adv-pack-fights" ${window.__packFightsOpen ? 'open' : ''} ontoggle="if(window.__packFightsOpen!==this.open){window.__packFightsOpen=this.open;renderAdventure();}"><summary class="adv-h" style="cursor:pointer">Encounters (${sp.encounters.length}) <span class="adv-sum-sub">${game.party().length ? `rated for your party of ${game.party().length} at level ${plv}` : 'rated once your party is added'}</span></summary>
      ${window.__packFightsOpen ? `<div class="adv-pack-list">${list}</div>` : ''}</details>
    ${sp.sites.length ? `<h3 class="adv-h" style="margin-top:10px">Places to explore ${Glossary.btn('oracle')} <span class="adv-sum-sub">run them the Dungeon Oracle way, one area at a time</span></h3><ul class="adv-sites">${sp.sites.map(siteRow).join('')}</ul>` : ''}</div>`;
}
// Fight or Ambush on a pack's fight: one question first when it is too strong for the party now (NP-06).
function packFightAsk(mod, enc, surprise) {
  const sp = SRDEngine.scenePack(SRDEngine.MODULES[mod]); const e = sp && sp.encounters.find(x => x.id === enc);
  const r = e && rateFight(e.creatures);
  if (!r || r.rating !== 'Beyond High') return packFight(mod, enc, surprise);
  const L = partyLevel(game.context() || {}), many = game.party().length > 1;
  engDialog(`${surprise ? 'Ambush' : 'Fight'} ${e.title}?`, `<p>This fight is far too strong for ${many ? `a level ${L} party and will probably kill your heroes` : `a level ${L} hero and will probably kill them`}.</p>
    <div class="dlg-btns"><button class="btn-danger-solid" data-close onclick='packFight(${J(mod)},${J(enc)}${surprise ? `,${J(surprise)}` : ''})'>${surprise ? 'Ambush' : 'Fight'} anyway</button><button data-close autofocus>Pick another fight</button></div>`);
  return false;
}
// One of a pack's fights, now: an improvised encounter in the running campaign, handed to 🎲 Play (engine/layout.js fightOnPlay).
function packFight(mod, enc, surprise) {
  if (!ensureCampaign()) return false;
  const r = run({ type: 'startEncounter', pack: mod, encounter: enc, runAuto: false, ...(surprise ? { surprise } : {}) });
  if (!r || !r.ok) return false;
  const c = game.view().campaign || {};
  const id = Object.keys(c.encounters || {}).filter(k => c.encounters[k] === 'active' && ((c.adhoc || {})[k] || {}).packRef === `${mod}:${enc}`).pop();
  return id && typeof fightOnPlay === 'function' ? fightOnPlay(id, surprise) : true;
}
function packDungeon(mod, site) {
  if (!ensureCampaign()) return false;
  const r = run({ type: 'useScenePack', module: mod, site, go: true });
  return !!(r && r.ok);
}

function g2() { return game.creatures(); }
const panelBody = (p, ctx) => { try { return p.render(ctx, game) || ''; } catch (e) { return `<span class="muted">${esc(e.message)}</span>`; } };
function panelsHtml(ctx) {
  return SRDEngine.adventurePanels.filter(p => p.id !== 'maptravel').map(p => {
    const body = panelBody(p, ctx);
    return body ? `<h2 class="adv-h adv-h2">${esc(p.title || p.id)}</h2><div class="sub-card">${body}</div>` : '';
  }).join('');
}
// The right column's Travel box (UI-07): the 🧭 Map travel panel. Without #advTravel (an older page) it stays with the other panels.
function drawTravel(ctx) {
  const box = $('advTravel'), p = SRDEngine.adventurePanels.find(x => x.id === 'maptravel'); if (!box || !p) return;
  const html = `<div class="adv-travel">${panelBody(p, ctx)}</div>`;
  if (box.innerHTML !== html) box.innerHTML = html;
}

function journalHtml(ctx) {
  const list = (ctx.journal || []).slice().reverse();
  return `<h2 class="adv-h adv-h2"><span aria-hidden="true">📓</span> Journal</h2><label class="field-label" for="journalIn">Add to the campaign journal</label><div class="inline-group"><input type="text" id="journalIn" placeholder="Write what happened, a rumor, a thought…" onkeydown="if(event.key==='Enter')addJournal()"><button class="act-btn" onclick="addJournal()">Add</button></div>
    <div class="adv-journal">${list.map(j => `<div><span class="muted">Day ${j.day} ${String(j.hour).padStart(2, '0')}:00</span> ${esc(j.text)}</div>`).join('') || '<span class="muted">Nothing yet.</span>'}</div>`;
}
function addJournal() { const t = $('journalIn').value.trim(); if (!t) return; run({ type: 'journal', text: t }); }
function partyRest(kind) { const n = prompt('How many Hit Dice should each character spend?', '1'); if (n === null) return; run({ type: 'shortRest', hitDice: parseInt(n) || 0 }); void kind; }
function passTime() { const n = prompt('How many hours pass?', '1'); if (n === null) return; const h = parseFloat(n); if (h > 0) run({ type: 'advanceTime', hours: h }); }

// ---- World box: trips, purse, gear, factions (engine/world.js) ----
SRDEngine.adventurePanels.unshift({
  id: 'world', title: '🗺️ World',
  render(ctx, g) {
    const w = ctx.systems && ctx.systems.world; if (!w) return '';
    const busy = g.view().combat.active; const h = [];
    const pcs = g.creatures().filter(c => c.side === 'party');
    // simple trip: distance + way of travelling; the journal logs how long it took
    h.push(`<div class="inline-group" style="margin:4px 0" title="Logs how long the trip took and moves the clock on">🚶 Trip <input type="number" id="tripMiles" min="0.1" step="0.1" placeholder="miles" aria-label="Trip length in miles" style="width:5.5em">
      <select id="tripMode" aria-label="How you travel" style="width:auto">${(w.modes || []).map(m => `<option value="${esc(m.id)}">${esc(m.name)} (${m.mph} mph${m.perDay >= 24 ? ', day and night' : ''})</option>`).join('')}</select>
      <input type="text" id="tripTo" placeholder="to (optional)" aria-label="Going to (optional)" style="width:8em">
      <button class="act-btn" ${busy ? 'disabled' : ''} onclick="if(+$('tripMiles').value>0)run({type:'trip',miles:+$('tripMiles').value,mode:$('tripMode').value,to:$('tripTo').value.trim()||undefined})">Go</button></div>`);
    h.push(`<div class="adv-row"><span>💰 Purse: <b>${w.gold}</b> gp</span><button class="act-btn ghost" onclick="purse()" aria-label="Add or spend gold">±</button></div>`);
    if (w.items.length) h.push(w.items.map(i => `<div class="adv-row"><span>${esc(i.name)}${i.charges !== null && i.charges !== undefined ? ` <span class="muted">(${i.charges} charges)</span>` : ''}${i.holder ? ` <span class="muted">· ${esc((pcs.find(p => p.id === i.holder) || {}).name || i.holder)}${i.attuned ? ', attuned' : ''}</span>` : ''}</span>
      <select class="act-btn" style="width:auto" aria-label="Give ${esc(i.name)} to" onchange='if(this.value)run({type:"equipItem",item:${J(i.uid)},to:this.value})'><option value="">give to…</option>${pcs.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
      <button class="act-btn" onclick='run({type:"useItem",item:${J(i.uid)}})'>Use</button><button class="act-btn ghost" title="Drop / sell" onclick='run({type:"dropItem",item:${J(i.uid)}})' aria-label="Drop or sell ${esc(i.name)}">×</button></div>`).join(''));
    h.push(`<div class="inline-group" style="margin-top:4px"><input type="text" id="newItem" placeholder="Add an item (name or id)" aria-label="Add an item (name or id)"><button class="act-btn" onclick="if($('newItem').value.trim())run({type:'giveItem',item:$('newItem').value.trim()})">Add</button></div>`);
    if (w.factions.length) h.push(`<div class="muted" style="font-size:.8rem;margin-top:6px">🏳️ ${w.factions.map(f => `${esc(f.name)} ${f.reputation >= 0 ? '+' : ''}${f.reputation}`).join(' · ')}</div>`);
    return h.join('');
  }
});
function purse() { const n = prompt('Gold to add (use a minus sign to spend):', '0'); if (n === null) return; const v = parseFloat(n); if (v) run({ type: 'gold', amount: v }); }

// ---- 🧭 Map travel (engine/world.js travelDays): a scene pack's encounter table, a number of days, one click ----
// The tables are plain data in each pack (pack.encounterTables), so the DM edits or adds them there.
function roadTables() { return Object.values(SRDEngine.MODULES).filter(m => (m.encounterTables || []).length); }
SRDEngine.adventurePanels.splice(1, 0, {
  id: 'maptravel', title: '🧭 Map travel',
  render(ctx, g) {
    const w = (ctx.systems && ctx.systems.world) || {}; const packs = roadTables();
    if (!packs.length) return `<span class="muted" style="font-size:.82rem">No encounter tables loaded. A scene pack brings them (encounterTables in its pack.js, e.g. Storm King's Thunder's wilderness tables).</span>`;
    const busy = g.view().combat.active, road = w.road, fight = w.roadFight;
    const pk = packs.find(m => m.id === window.__roadPack) || packs[0];
    const tb = pk.encounterTables.find(t => t.id === window.__roadTable) || pk.encounterTables[0];
    const ch = tb.chance || { dice: '1d20', min: 18 };
    const h = [];
    if (road) h.push(`<div class="act-row" style="margin:4px 0"><span class="muted">On the road: day ${road.day} of ${road.days} (${esc((((SRDEngine.MODULES[road.pack] || {}).encounterTables || []).find(t => t.id === road.table) || {}).title || road.table)}).</span>
      <button class="act-btn primary" ${busy ? 'disabled' : ''} onclick="run({type:'continueTravel'})">Carry on (${road.daysLeft} day${road.daysLeft === 1 ? '' : 's'} left)</button><button class="act-btn ghost" onclick="run({type:'stopTravel'})" title="End the trip where the party is">Stop</button></div>`);
    if (fight) h.push(`<div class="adv-row"><span>⚔️ <b>${esc(fight.title)}</b> <span class="muted">${esc(fight.creatures.map(cr => `${cr.count}× ${cr.name || (SRDEngine.lookupMonster(cr.ref) || {}).name || cr.ref}`).join(', '))}${(r => r ? ` · ${esc(r)} for your party` : '')(rating(fight.creatures))}</span></span>
      <button class="act-btn primary" ${busy ? 'disabled' : ''} aria-label="Fight ${esc(fight.title)}" title="Rolls Initiative and plays this fight on 🎲 Play" onclick="roadFight()">Fight</button><button class="act-btn" ${busy ? 'disabled' : ''} aria-label="Ambush ${esc(fight.title)}" title="You catch them unaware: they are surprised" onclick="roadFight('enemy')">Ambush</button><button class="act-btn ghost" aria-label="Avoid ${esc(fight.title)}" title="Avoided, talked down or ridden past" onclick="run({type:'dropRoadFight'})">Avoid</button></div>`);
    h.push(`<div class="adv-road">
      <label class="adv-road-l" for="roadPack">Pack</label><select id="roadPack" title="Source: the scene pack whose tables to use" onchange="window.__roadPack=this.value;window.__roadTable=null;renderAdventure()">${packs.map(m => `<option value="${esc(m.id)}" ${m.id === pk.id ? 'selected' : ''}>${esc(m.title || m.id)}</option>`).join('')}</select>
      <label class="adv-road-l" for="roadTable">Encounters</label><select id="roadTable" title="Which encounter table" onchange="window.__roadTable=this.value;renderAdventure()">${pk.encounterTables.map(t => `<option value="${esc(t.id)}" ${t.id === tb.id ? 'selected' : ''}>${esc(t.title || t.id)}</option>`).join('')}</select>
      <label class="adv-road-l" for="roadDays">Days</label><span class="adv-road-days"><input type="number" id="roadDays" min="1" max="60" step="1" value="${esc(String(window.__roadDays || 1))}" title="Days on the road" onchange="window.__roadDays=+this.value">
      <label class="muted" title="Camp and take a Long Rest each night on the road"><input type="checkbox" id="roadRest" ${window.__roadRest === false ? '' : 'checked'} onchange="window.__roadRest=this.checked"> Long rest each night</label></span></div>
      <div class="adv-road-btns"><button class="act-btn primary adv-travel-go" ${busy || road || fight ? 'disabled' : ''} title="${fight ? 'A road fight is waiting: Fight, Ambush or Avoid it first. ' : ''}Each day: 8 hours on the road, weather and fate, an encounter check (${esc(ch.dice)}, ${esc(String(ch.min))}+), then camp. A fight pauses the trip." onclick="roadGo()">🧭 Travel</button>
      <button class="act-btn" ${busy ? 'disabled' : ''} title="Roll once on this table now (no encounter check, no time passes)" onclick="roadRoll()">🎲 Roll once</button></div>
      <div class="muted" style="font-size:.76rem">${esc(tb.title || tb.id)}: ${esc(tb.dice || 'd100')}, ${(tb.rows || []).length} results; encounter on ${esc(ch.dice)} ${esc(String(ch.min))}+ each day${tb.ref && tb.ref.page ? ` · p.${esc(String(tb.ref.page))}` : ''}. Results go to the log and the journal.</div>`);
    return h.join('');
  }
});
function roadPick() { return { pack: ($('roadPack') || {}).value, table: ($('roadTable') || {}).value }; }
function roadGo() {
  const days = parseInt(($('roadDays') || {}).value, 10);
  if (!(days >= 1 && days <= 60)) { alert('Give 1 to 60 days.'); return false; }
  if (!ensureCampaign()) return false;
  const r = run({ type: 'travelDays', ...roadPick(), days, autoRest: !!($('roadRest') || {}).checked });
  return !!(r && r.ok);
}
function roadRoll() { if (!ensureCampaign()) return false; const r = run({ type: 'rollEncounter', ...roadPick() }); return !!(r && r.ok); }
// The rolled fight, now: an improvised encounter in the running campaign, handed to 🎲 Play (engine/layout.js fightOnPlay).
function roadFight(surprise) {
  const f = (((game.context() || {}).systems || {}).world || {}).roadFight; if (!f) return false;
  const r = run({ type: 'startEncounter', title: f.title, creatures: f.creatures, runAuto: false, ...(surprise ? { surprise } : {}) });
  if (!r || !r.ok) return false;
  const c = game.view().campaign || {};
  const id = Object.keys(c.encounters || {}).filter(k => c.encounters[k] === 'active' && (c.adhoc || {})[k]).pop();
  return id && typeof fightOnPlay === 'function' ? fightOnPlay(id, surprise) : true;
}

// NP-02/NP-07: "Start an adventure" and "Begin the adventure" on 🎲 Play send you here with a one-shot
// localStorage 'soloDndAutoStart' = { journey: 'new' | 'begin' | 'pack', pack }. The sheet's party joins the
// campaign (addMyCharacter), Free play starts if no campaign runs (startCampaign), then: a pack journey stays here
// with that scene pack picked; the others go back to 🎲 Play, where the Next step line says to set the scene.
function autoStart() {
  let a = null; try { a = JSON.parse(localStorage.getItem('soloDndAutoStart') || 'null'); localStorage.removeItem('soloDndAutoStart'); } catch (e) { return; }
  if (!a || typeof a !== 'object') return;
  if (sheetHeroes(true).length) addMyCharacter();
  if (game.party().length && !game.view().campaign && $('modPick')) window.startCampaign();
  if (a.journey === 'pack') {
    if (a.pack && (SRDEngine.MODULES || {})[a.pack]) window.__packPick = a.pack;
    renderAdventure();
    const box = document.querySelector('.adv-packs'); if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start' });
    return;
  }
  if (game.view().campaign) { openSheetTab('play'); autoStart.go('index.html'); }
}
autoStart.go = url => { location.href = url; };   // a test replaces this
document.addEventListener('DOMContentLoaded', () => { let n = 0; const t = () => (typeof game === 'undefined' || !game ? (++n < 100 && setTimeout(t, 30)) : autoStart()); setTimeout(t, 0); });
