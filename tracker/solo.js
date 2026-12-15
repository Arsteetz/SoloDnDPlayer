// Solo tab: the desktop app's solo-play rules (engine/solo.js, unchanged) on the phone. Oracle, keywords, scenes and
// events, encounters built from the SRD monsters for your party's level, and the generators (NPCs, quests, travel,
// dungeons...). The site ships the generic tables in engine/solo.js; a content pack's soloTables section adds a
// book's tables and oracles (tools/solo-tables-pack.js). Every result is written to the roll log, so it goes
// wherever the log goes.
(function () {
  const E = window.SRDEngine, C = E.content, KEY = 'mobileTracker.solo';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const App = () => window.TrackerApp;

  // A pack's soloTables: { oracles: {...}, tables: {...} }, the shape of window.SoloTables.packs that engine/solo.js reads.
  const reg = () => ((window.SoloTables = window.SoloTables || { packs: {} }).packs);
  C.section('soloTables', {
    add(sec, pack) {
      if (!sec || typeof sec !== 'object' || (!sec.tables && !sec.oracles)) return { problems: ['soloTables needs tables or oracles'] };
      reg()[pack.id] = { name: pack.name, private: !!pack.private, oracles: sec.oracles || {}, tables: sec.tables || {} };
      return { count: Object.keys(sec.tables || {}).length + Object.keys(sec.oracles || {}).length };
    },
    remove(id) { delete reg()[id]; }
  });

  let trapN = '';   // the trap picked on the Trap card
  let held = null, lootSet = { tier: '', n: 1 };   // held: treasure rolled and not yet taken ({ gp, items }); lootSet: the Treasure card's two boxes
  let findQ = '';   // the table search box
  // Your own tables: kept with the campaign (so backups and Undo have them) and offered to the engine as one more pack.
  const myEd = { id: '', open: false };   // the table in the editor ('' is a new one), and whether the editor is unfolded
  function mine() { const S = App().state(), m = S.myTables = S.myTables || {}; if (Object.keys(m).length) reg().mine = { name: 'Your tables', tables: m }; else delete reg().mine; return m; }
  function myCard() {
    const m = mine(), t = m[myEd.id];
    return `<details${myEd.open ? ' open' : ''} id="myTables"><summary>Your tables${Object.keys(m).length ? ` (${Object.keys(m).length})` : ''}</summary>
      <select id="myPick" aria-label="Table to edit"><option value="">New table…</option>${Object.entries(m).map(([id, x]) => `<option value="${esc(id)}"${id === myEd.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <input id="myName" placeholder="Table name" aria-label="Table name" value="${esc(t ? t.name : '')}">
      <textarea id="myLines" rows="5" placeholder="One result per line. Repeat a line to make it more likely." aria-label="Results, one per line">${esc(t ? t.list.join('\n') : '')}</textarea>
      <div class="row gap wrap">${btn('mySave', 'Save')}${t ? btn('table', '🎲 Roll it', `data-v="${esc(myEd.id)}"`) + btn('myDel', 'Delete') : ''}</div>
      <p class="small muted">Your tables are saved with the campaign and show up in the search and the "Any table" list.</p></details>`;
  }
  let camped = '';   // how the last night's camp went ('quiet' | 'disturbed'), until the Long Rest is taken or play moves on
  let s, last = null, enc = null, follow = {};   // follow: what the last Explore found that has a next step ({ npc, clue })
  function solo() {
    if (s) return s;
    let state = null; try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* fresh */ }
    s = E.createSolo(state ? { state } : {});
    // party levels for encounters and tiers: the heroes (TrackerApp.budgetParty), not their companions
    s.setHost({ party: () => App().budgetParty() });
    s.on(e => {
      last = e;
      const html = `🔮 <b>${esc(e.title)}</b>: ${esc(e.text).replace(/\n/g, '<br>')}`;
      // TrackerApp.log writes the roll log and the journal together (the journal PR); before it, the roll log only
      if (App().log) App().log(html); else { const L = App().state().log; L.unshift({ t: Date.now(), text: html }); L.splice(200); }
    });
    return s;
  }
  // The campaign clock lives with the journal: the solo engine's day and time of day follow it.
  const sync = () => { const J = App().state().journal; if (J) Object.assign(solo().state.world, { day: J.day, time: window.Tracker.dayPart(J.hour ?? 8) }); };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(s.toJSON())); } catch (e) { App().toast('Could not save the solo journal: storage is full.'); } };

  const ENVS = ['wilderness', 'urban', 'dungeon'];
  const TERRAINS = ['forest', 'grassland', 'hills', 'mountain', 'arctic', 'desert', 'swamp', 'coastal', 'underdark'];
  const AREAS = [['wild', 'Wilderness'], ['wildspecial', 'Special wilderness'], ['room', 'Room'], ['roomspecial', 'Special room'], ['passage', 'Passage']];
  const btn = (act, label, extra = '') => `<button class="small" data-solo="${act}" ${extra}>${label}</button>`;

  const oracleList = () => Object.entries(solo().oracles()).filter(([k]) => k !== 'npc');
  function curOracle() { const orcs = oracleList(), k = solo().state.settings.oracle; return orcs.some(([x]) => x === k) ? k : (orcs.find(([x]) => x === 'tsat2') || orcs[0])[0]; }
  // The quick bar's Oracle (any page): the likelihoods of the oracle picked on the Solo page. Returns the result.
  const quick = { likes: () => solo().LIKELIHOOD ? E.solo.likeLabels(curOracle()) : [],
    ask(q, v) { last = null; sync(); solo().ask(q || 'Oracle', v, { oracle: curOracle() }); keep(); return last; } };

  // The SRD's example traps at the level of the hero on screen: checks to find or disarm one, and Spring it for the save and damage.
  function trapCard() {
    const TR = window.Tracker, c = App().hero(), lvl = TR.level(c), list = TR.trapsFor(lvl), tr = list.find(t => t.name === trapN), x = tr && TR.trapAt(tr, lvl);
    return `<section class="card"><h2>Trap</h2>
      <div class="row gap"><select id="soloTrap" aria-label="Trap"><option value="">Pick a trap…</option>${list.map(t => `<option${t.name === trapN ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select>${btn('trapRandom', '🎲 Random')}</div>
      ${tr ? `<p class="small"><b>Trigger:</b> ${esc(tr.trigger)}. <b>Effect at level ${lvl}:</b> ${tr.save ? `${tr.save.abil.toUpperCase()} save DC ${x.dc}` : 'no save'}${x.parts.length ? `, ${x.parts.map(q => `${tr.darts ? '1d3 × ' : ''}${q.dice} ${q.type}`).join(' + ')}${tr.half ? ' (half on a success)' : ''}` : ''}${tr.cond ? `, ${tr.cond[0]} ${esc(tr.cond[1])}` : ''}. ${esc(tr.after || '')}</p>
        <div class="row gap wrap">${tr.detect.map(([k, dc, what], i) => `<button class="small" data-solo="trapCheck" data-v="${i}" title="${esc(what)}">${esc(TR.SKILL_NAMES[k] || k)} DC ${dc}: ${esc(what.split(' (')[0].split(':')[0])}</button>`).join('')}</div>
        <p class="small muted">${esc(tr.disarm)}</p>
        <button class="wide danger" data-solo="trapSpring">Spring it on ${esc(c.name || 'the hero on screen')}</button>` : '<p class="small muted">Checks to find and disarm it, and the save and damage if it goes off. Where the trap is stays on your map.</p>'}
    </section>`;
  }

  // Influence (2024): who, how they feel about you and their INT, kept across the page's redraws
  const inf = { name: '', att: 'indifferent', int: '' };
  const ATT = { friendly: 3, indifferent: 0, hostile: -3 };
  function influenceCard() {
    return `<h3>Influence</h3>
      <div class="row gap"><input id="infName" placeholder="Who" aria-label="Who you are asking" value="${esc(inf.name)}"><select id="infAtt" aria-label="Attitude">${Object.keys(ATT).map(k => `<option value="${k}"${k === inf.att ? ' selected' : ''}>${cap(k)}</option>`).join('')}</select>
        <input id="infInt" type="number" inputmode="numeric" min="1" max="30" placeholder="INT" aria-label="Its Intelligence score" class="narrow" value="${esc(inf.int)}"></div>
      <div class="row gap wrap">${btn('infWill', '🤔 Willing?')}${['persuasion', 'deception', 'intimidation', 'performance', 'animal'].map(k => btn('inf', esc(window.Tracker.SKILL_NAMES[k]), `data-v="${k}"`)).join('')}</div>
      <p class="small muted">Willing does it and Unwilling will not: you decide, or roll "Willing?". If Hesitant, make the check: DC ${window.Tracker.influenceDC(inf.int)} (15, or its Intelligence score if higher). Friendly gives Advantage, Hostile Disadvantage. After a failure, wait 24 hours before asking the same way again.</p>`;
  }
  const H = () => App().HAZARDS;
  // An extended challenge: successes before failures, counted by you. Kept in the campaign state, so Undo and backups have it.
  const chalSet = { need: 3, fail: 3 };   // the two boxes, kept across the page's redraws
  function challengeCard() {
    const ch = App().state().challenge;
    return `<h3>Extended challenge</h3>${ch ? `<p class="small"><b>${ch.ok}/${ch.need}</b> successes · <b>${ch.bad}/${ch.fail}</b> failures</p>
      <div class="row gap wrap">${btn('chal', '✓ Success', 'data-v="ok"')}${btn('chal', '✗ Failure', 'data-v="bad"')}${btn('chal', 'End', 'data-v="end"')}</div>`
      : `<div class="row gap"><label class="small">Successes <input id="chalNeed" type="number" min="1" value="${chalSet.need}" class="narrow"></label><label class="small">before failures <input id="chalFail" type="number" min="1" value="${chalSet.fail}" class="narrow"></label>${btn('chal', 'Start', 'data-v="start"')}</div>`}`;
  }
  function challenge(so, v) {
    const S = App().state(), ch = S.challenge;
    if (v === 'start') { S.challenge = { need: chalSet.need, fail: chalSet.fail, ok: 0, bad: 0 }; return so.add('event', 'Extended challenge', `${S.challenge.need} successes before ${S.challenge.fail} failures.`); }
    if (v === 'end' || !ch) { delete S.challenge; return; }
    ch[v]++;
    if (ch.ok >= ch.need || ch.bad >= ch.fail) { so.add('event', 'Extended challenge', ch.ok >= ch.need ? `Success, with ${ch.bad} failure${ch.bad === 1 ? '' : 's'} along the way.` : `Failed, with ${ch.ok} of ${ch.need} successes.`); delete S.challenge; }
  }
  // A thread: tap its name to open it, then set where it stands and keep notes on it.
  let selT = '';
  const STATUS = { open: 'Active', hold: 'On hold', done: 'Done', failed: 'Failed' };
  function threadRow(t) {
    const st = STATUS[t.status] ? t.status : 'done';   // older saves say "closed"
    return `<li><button class="ghost" data-solo="selThread" data-v="${esc(t.id)}" aria-expanded="${t.id === selT}"><b>${esc(t.name)}</b></button> <span class="small muted">${esc(t.kind)}${st === 'open' ? '' : ' · ' + STATUS[st]}</span>
      ${t.id === selT ? `<div class="row gap"><select data-thread-status="${esc(t.id)}" aria-label="Status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${k === st ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <textarea data-thread-notes="${esc(t.id)}" rows="3" placeholder="Notes" aria-label="Notes on ${esc(t.name)}">${esc(t.notes || '')}</textarea>` : ''}</li>`;
  }
  // the tier picked on the Treasure card, or the one that fits the hero's level
  const lootTier = () => lootSet.tier !== '' ? +lootSet.tier : E.solo.tierOf(window.Tracker.level(App().hero())) - 1;
  function render() {
    mine();
    const so = solo(), st = so.state, w = st.world, has = id => !!so.table(id);
    const orcs = oracleList(), cur = curOracle();
    const books = Object.values(reg()).map(p => p.name);
    const tables = Object.entries(so.tables()).sort((a, b) => String(a[1].name).localeCompare(b[1].name));
    const live = t => t.status === 'open' || t.status === 'hold', open = (st.threads || []).filter(live), over = (st.threads || []).filter(t => !live(t));
    const recent = st.journal.slice(-12).reverse();
    $('tab-solo').innerHTML = `
      <section class="card"><h2>Oracle</h2>
        <input id="soloQ" placeholder="Ask a yes/no question…" aria-label="Question">
        <div class="chips">${so.LIKELIHOOD ? E.solo.likeLabels(cur).map(([k, l]) => `<button class="chip" data-solo="ask" data-v="${k}">${esc(l)}</button>`).join('') : ''}</div>
        <div class="row gap"><input id="soloPct" type="number" inputmode="numeric" min="1" max="99" placeholder="%" aria-label="Percent chance of yes" class="narrow">${btn('pct', '🎯 % chance')}
          <input id="soloRaw" type="number" inputmode="numeric" min="1" max="100" placeholder="die" aria-label="The die you rolled yourself" title="Rolled it at the table? Enter the d20 (or the d100 for a % chance) and the answer uses it." class="narrow"></div>
        ${last ? `<p class="solo-last"><b>${esc(last.title)}</b><br>${esc(last.text).replace(/\n/g, '<br>')}${last.data && last.data.dice ? `<br><span class="small muted">${esc(typeof last.data.dice === 'string' ? last.data.dice : Object.entries(last.data.dice).map(([k, v]) => `${k} ${v}`).join(' · '))}</span>` : ''}</p>` : ''}
        ${enc && enc.monsters.length || follow.npc || follow.clue ? `<div class="row gap wrap">${enc && enc.monsters.length ? btn('intro', '👁️ How it opens') : ''}${follow.npc ? btn('npcReact', `🧑 ${esc(follow.npc.name || 'NPC')}: willing?`) : ''}${follow.clue ? btn('clueKeep', '🔎 Keep the clue') : ''}</div>` : ''}
        ${enc && enc.monsters.length ? `<button class="wide" data-solo="addEnc">Add to enemies: ${esc(enc.monsters.map(m => `${m.count > 1 ? m.count + '× ' : ''}${m.name}`).join(', '))}</button>` : ''}
        <div class="row gap wrap"><select id="soloKw" aria-label="Keywords from"><option value="">Any keywords</option>${tables.filter(([id, t]) => t.list && /kw\.|keyword|verbs/.test(id)).map(([id, t]) => `<option value="${esc(id)}"${id === so.settings.kwList ? ' selected' : ''}>${esc(t.name.replace(/^Keywords: /, ''))}</option>`).join('')}</select>${btn('kw', '🗝️ Keywords')}${btn('notice', '👀 Anything here?')}${btn('scene', '🎬 New scene')}${btn('story', '🌀 Plot twist', 'data-v="twist"')}${btn('story', '💡 Discovery', 'data-v="discovery"')}</div>
        <label>Oracle <select id="soloOracle">${orcs.map(([k, o]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
        <p class="small muted">${books.length ? `Tables from: ${books.map(esc).join(', ')}.` : 'Generic tables. A content pack with soloTables adds a book\'s tables.'}</p>
      </section>
      <section class="card"><h2>Where you are</h2>
        <p class="small muted">🕰️ ${esc(window.Tracker.clockText(App().state().journal))}</p>
        <div class="row gap"><select id="soloEnv" aria-label="Environment">${ENVS.map(k => `<option${k === w.env ? ' selected' : ''}>${k}</option>`).join('')}</select>
          <select id="soloTerrain" aria-label="Terrain">${TERRAINS.map(k => `<option${k === w.terrain ? ' selected' : ''}>${k}</option>`).join('')}</select></div>
        <div class="row gap wrap">${btn('event', '⚡ Random event')}${btn('encRoll', '🎲 Encounter table')}${['low', 'moderate', 'high'].map(d => btn('enc', `⚔️ ${cap(d)}`, `data-v="${d}"`)).join('')}</div>
        <div class="row gap"><select id="soloArea" aria-label="Explore area">${AREAS.map(([k, l]) => `<option value="${k}"${k === (w.area || 'room') ? ' selected' : ''}>${l}</option>`).join('')}</select>${btn('explore', '🔦 Explore')}</div>
      </section>
      <section class="card"><h2>Treasure</h2>
        <div class="row gap"><select id="lootTier" aria-label="Challenge Rating of the monsters">${window.Tracker.LOOT.map((L, i) => `<option value="${i}"${i === lootTier() ? ' selected' : ''}>${L.cr}</option>`).join('')}</select>
          <input id="lootN" type="number" inputmode="numeric" min="1" value="${lootSet.n}" aria-label="How many monsters" title="How many monsters" class="narrow"></div>
        <p class="small">Carried: <b>${esc(window.Tracker.lootDice(lootTier(), 'each'))}</b>. Hoard: <b>${esc(window.Tracker.lootDice(lootTier(), 'hoard'))}</b>.</p>
        <div class="row gap wrap">${btn('loot', '🪙 What they carried', 'data-v="each"')}${btn('loot', '👑 Hoard', 'data-v="hoard"')}${btn('lootItem', '🎁 A magic item')}</div>
        ${held ? `<div class="row gap"><label class="small">GP <input id="lootGp" type="number" inputmode="numeric" min="0" value="${esc(held.gp)}" aria-label="Gold found"></label><button data-solo="lootTake">Give to ${esc(App().hero().name || 'the hero on screen')}${held.items.length ? `, with ${held.items.length} item${held.items.length > 1 ? 's' : ''}` : ''}</button></div>
          ${held.items.length ? `<p class="small">${held.items.map(esc).join(', ')}</p>` : ''}` : ''}
        <p class="small muted">Nothing here happens by itself: treasure is rolled only when you tap. ${App().state().mode === 'auto' ? 'The app rolls the dice, and you can change the gold before giving it.' : 'With "I roll" on, you roll the dice above and type the gold; tap "A magic item" once for each item your hoard roll gives.'}</p>
      </section>
      <section class="card"><h2>Published adventure</h2>
        <p class="small muted">Playing from a book without reading ahead. The book always wins: these only answer what you choose to ask.</p>
        <div class="row gap"><input id="bookN" type="number" inputmode="numeric" min="1" placeholder="Areas" aria-label="How many areas the adventure has" class="narrow" value="${(st.book || {}).n || ''}"><input id="bookLast" type="number" inputmode="numeric" min="1" placeholder="Final" aria-label="Number of the final area, kept for last" title="The number of the final area, kept for last" class="narrow" value="${(st.book || {}).last || ''}">${btn('book', '🗺️ Next area', 'data-v="next"')}</div>
        ${st.book && st.book.visited.length ? `<p class="small">Visited: ${st.book.visited.join(', ')} <button class="ghost small" data-solo="book" data-v="reset">Start over</button></p>` : ''}
        <div class="row gap wrap">${btn('book', '📖 As written?', 'data-v="written"')}${btn('book', '👹 Creatures here?', 'data-v="creatures"')}${btn('book', '💂 Guards at their post?', 'data-v="guards"')}${btn('book', '🚶 Wanderers?', 'data-v="wander"')}</div>
      </section>
      ${trapCard()}
      <section class="card"><h2>Hazards</h2><p class="small muted">On ${esc(App().hero().name || 'the hero on screen')}.</p>
        <div class="row gap"><input id="soloFall" type="number" inputmode="numeric" min="0" step="10" placeholder="ft" aria-label="Feet fallen" class="narrow"><label class="small"><input type="checkbox" id="soloFallWater"> into water, check made</label>${btn('haz', '🪂 Fall', `data-v="falling" title="${esc(H().falling)}"`)}</div>
        <div class="row gap wrap">${btn('haz', '🔥 Burning: 1d4', `data-v="burning" title="${esc(H().burning)}"`)}${btn('haz', '🫁 Out of breath', `data-v="suffocation" title="${esc(H().suffocation)}"`)}${btn('haz', '💧 No water today', `data-v="dehydration" title="${esc(H().dehydration)}"`)}
          ${btn('haz', '🍞 Half rations', `data-v="malnutrition" title="${esc(H().malnutrition)}"`)}${btn('haz', '🍽️ Starving (day 5+)', `data-v="starving" title="${esc(H().malnutrition)}"`)}</div>
        <details class="small"><summary class="muted">The rules</summary>${Object.values(H()).map(t => `<p>${esc(t)}</p>`).join('')}</details>
      </section>
      <section class="card"><h2>Generators</h2>
        <div class="row gap wrap">${btn('npc', '🧑 NPC')}${btn('quest', '📜 Quest')}${btn('villain', '😈 Villain')}${btn('tavern', '🍺 Tavern')}${btn('rumour', '👂 Rumour')}${btn('challenge', '🧗 Skill challenge')}
          ${btn('weather', '🌦️ Weather')}${btn('camp', '🏕️ Night camp')}${btn('fate', '🌅 Fate')}</div>
        ${camped ? `<button class="wide" data-solo="campRest">${camped === 'quiet' ? '🛌 Long Rest for the party' : '🛌 Finish the Long Rest after that (1 hour longer)'}</button>${camped === 'disturbed' ? '<button class="wide" data-solo="campShort" title="A Long Rest broken after at least 1 hour still gives a Short Rest">⛺ Break camp (Short Rest only)</button>' : ''}` : ''}
        <h3>Travel</h3>
        <div class="row gap"><select id="soloPace" aria-label="Travel pace">${Object.entries(window.Tracker.PACES).map(([k, p]) => `<option value="${k}"${k === (so.settings.pace || 'normal') ? ' selected' : ''}>${cap(k)}: ${p.day} miles a day</option>`).join('')}</select>${btn('travel', '🧭 Travel day')}</div>
        <div class="row gap"><input id="soloMiles" type="number" inputmode="numeric" min="1" placeholder="Miles" aria-label="Miles to go" class="narrow">${btn('trip', '🧮 How long?')}</div>
        <p class="small muted">${esc(window.Tracker.PACES[so.settings.pace || 'normal'].note)}. On mounts you can cover twice the distance for 1 hour, then they need a rest.</p>
        ${last && window.Tracker.checksIn(last.text).length ? `<div class="row gap wrap">${window.Tracker.checksIn(last.text).map((x, i) => btn('lastCheck', `🎲 ${esc(x.label)}`, `data-v="${i}"`)).join('')}</div>` : ''}
        ${challengeCard()}
        ${influenceCard()}
        <h3>Describe the place</h3>
        <div class="row gap wrap">${btn('dgn', '🏰 New dungeon', 'data-v="start"')}${btn('dgn', '🚪 Room', 'data-v="room"')}${btn('dgn', '➡️ Passage', 'data-v="passage"')}
          ${['door', 'stairs', 'secret_door', 'trap'].filter(k => has('tsat1.dgn.' + k) || has('generic.dgn.' + k)).map(k => btn('dgn', cap(k.replace('_', ' ')), `data-v="${k}"`)).join('')}
          ${btn('cave', 'Tunnel', 'data-v="tunnel"')}${btn('cave', 'Cavern', 'data-v="cavern"')}${btn('city', '🏙️ City street')}${btn('wild', '🌲 The land')}</div>
        <div class="row gap"><input id="soloFind" type="search" placeholder="Search the tables" aria-label="Search the tables" value="${esc(findQ)}"></div>
        ${findQ.trim() ? (found => `<div class="row gap wrap">${found.slice(0, 12).map(x => btn('table', esc(x.name), `data-v="${esc(x.id)}" title="${esc(x.hit)}"`)).join('') || '<span class="small muted">No table has that.</span>'}</div>${found.length > 12 ? `<p class="small muted">${found.length - 12} more. Type more to narrow it down.</p>` : ''}`)(window.Tracker.tableSearch(so.tables(), findQ)) : ''}
        ${myCard()}
        <label>Any table <select id="soloTable"><option value="">Pick a table…</option>${tables.map(([id, t]) => `<option value="${esc(id)}">${esc(t.name || id)}</option>`).join('')}</select></label>
      </section>
      <section class="card"><h2>Threads</h2>
        ${open.length ? `<ul class="log">${open.map(threadRow).join('')}</ul>` : '<p class="muted small">Quests, NPCs and places you roll are kept here.</p>'}
        ${over.length ? `<details class="small"><summary class="muted">Finished (${over.length})</summary><ul class="log">${over.map(threadRow).join('')}</ul></details>` : ''}
        <div class="row gap"><input id="soloThread" placeholder="Add a quest or lead" aria-label="New thread">${btn('addThread', 'Add')}</div>
      </section>
      <section class="card"><h2>Recent</h2>
        ${recent.length ? `<ul class="log">${recent.map(e => `<li><b>${esc(e.title)}</b>: ${esc(e.text).replace(/\n/g, '<br>')}</li>`).join('')}</ul>` : '<p class="muted small">Results show up here and in the roll log on the Play page.</p>'}
      </section>`;
  }

  // How an encounter opens (the app's own small tables): who has noticed whom, how far apart, and the first impression.
  // It never starts combat: you decide what happens next.
  const pick = xs => xs[Math.floor(Math.random() * xs.length)], d6 = () => 1 + Math.floor(Math.random() * 6);
  function intro(so, wild = so.state.world.env === 'wilderness') {
    const feet = (d6() + d6()) * (wild ? 20 : 5);
    const aware = pick(['They have not noticed you: you could hide, sneak past or strike first (they would be Surprised).', 'You notice each other at the same moment.', 'You notice each other at the same moment.',
      'They noticed you first: if it comes to a fight, you are Surprised.', 'Neither side has noticed the other yet: a Stealth check against their Passive Perception keeps it that way.']);
    const mood = pick(['Hostile', 'Hostile', 'Hostile', 'Wary: they watch what you do', 'Wary: they watch what you do', 'Indifferent: busy with something else']);
    const sur = /they would be Surprised/.test(aware) ? 'enemies' : /you are Surprised/.test(aware) ? 'party' : '';
    App().surprise(sur);   // the Play page's Surprise switch follows the opening; you can still change it there
    so.add('event', 'Encounter opens', `About ${feet} ft away. ${aware} First impression: ${mood}.${sur ? ' The Surprise switch on the Play page is set to match.' : ''}`);
  }

  // Adds the built encounter's SRD monsters to the Play page's enemy cards.
  function addEncounter() {
    const S = App().state(), M = E.MONSTERS || {}; let n = 0;
    enc.monsters.forEach(m => { for (let i = 0; i < m.count; i++) { S.enemies.push(window.Tracker.makeEnemy({ ...M[m.slug], key: m.slug }, m.count > 1 ? `${m.name} ${i + 1}` : m.name, Date.now() + Math.floor(Math.random() * 1e6) + n++)); } });
    enc = null; App().toast(`${n} ${n === 1 ? 'enemy' : 'enemies'} added on the Play page.`);
  }

  function act(a, v) {
    const so = solo(); sync();
    if (!/^camp(Rest|Short)$/.test(a)) camped = '';
    switch (a) {
      case 'ask': so.ask(($('soloQ').value || '').trim() || 'Oracle', v, { oracle: $('soloOracle').value, raw: +$('soloRaw').value }); break;
      case 'pct': so.chance(($('soloQ').value || '').trim() || 'Oracle', +$('soloPct').value || 50, { raw: +$('soloRaw').value }); break;
      case 'kw': so.keywords(2, { list: so.settings.kwList || undefined }); break;
      case 'notice': so.notice(); break;
      case 'scene': so.sceneCheck(); break;
      case 'event': so.randomEvent(); break;
      case 'encRoll': so.encounterRoll(); break;
      case 'enc': enc = so.buildEncounter(v, { env: so.state.world.env === 'wilderness' ? so.state.world.terrain : so.state.world.env }); so.add('event', 'Encounter', enc.text, { encounter: enc }); break;
      case 'addEnc': addEncounter(); break;
      case 'explore': { const r = so.explore(so.state.world.area || 'room'), hit = t => r.results.find(x => x && x.type === t), clue = r.found.find(f => /^🔎/.test(f));
        const e = hit('encounter'); follow = { npc: (hit('npc') || {}).npc, clue: clue && clue.replace(/^🔎 Clue: /, '') };
        if (e && e.encounter.monsters.length) { enc = e.encounter; intro(so, /^wild/.test(so.state.world.area || 'room')); } break; }
      case 'intro': intro(so); break;
      case 'lastCheck': { const x = window.Tracker.checksIn(last.text)[+v]; return App().skillCheck(x.k, x.dc, `${last.title}: ${x.label}`); }
      case 'chal': challenge(so, v); break;
      case 'haz': return App().hazard(v === 'starving' ? 'malnutrition' : v, { feet: $('soloFall').value, water: $('soloFallWater').checked, starving: v === 'starving' });
      case 'trapRandom': { const list = window.Tracker.trapsFor(window.Tracker.level(App().hero())); trapN = pick(list).name; so.add('event', 'Trap', `${trapN}: ${list.find(t => t.name === trapN).trigger}.`); break; }
      case 'trapCheck': { const tr = window.Tracker.TRAPS.find(t => t.name === trapN), [k, dc, what] = tr.detect[+v]; return App().skillCheck(k, dc, `${tr.name}: ${what.split(' (')[0]}`); }
      case 'trapSpring': return App().trapSpring(window.Tracker.TRAPS.find(t => t.name === trapN));
      case 'npcReact': { const n = follow.npc || {}; Object.assign(inf, { name: n.name || '', att: n.emotionMod > 0 ? 'friendly' : n.emotionMod < 0 ? 'hostile' : 'indifferent' }); }   // then roll, as "Willing?" does
      // falls through
      case 'infWill': so.npcReaction({ question: `Is ${inf.name || 'the NPC'} willing?`, emotionMod: ATT[inf.att], say: window.Tracker.willingness }); break;
      case 'inf': return App().skillCheck(v, window.Tracker.influenceDC(inf.int), `Influence ${inf.name || 'the NPC'}: ${window.Tracker.SKILL_NAMES[v]}`, inf.att === 'friendly' ? { adv: 'Friendly attitude' } : Object.assign({ fail: `${esc(inf.name || 'The NPC')} is not moved: wait 24 hours before asking the same way again.` }, inf.att === 'hostile' ? { dis: 'Hostile attitude' } : {}));
      case 'clueKeep': so.thread('clue', follow.clue.split(/[.:]/)[0].slice(0, 60), follow.clue, {}); delete follow.clue; App().toast('Clue kept under Threads.'); break;
      case 'npc': so.npc(); break;
      case 'quest': so.quest(); break;
      case 'villain': so.villain(); break;
      case 'tavern': so.tavern(); break;
      case 'rumour': so.rumour(); break;
      case 'challenge': so.skillChallenge(); break;
      case 'weather': so.add('travel', 'Weather', so.weather()); break;
      case 'travel': { const k = so.settings.pace || 'normal', p = window.Tracker.PACES[k];   // a day on the road and a night's camp
        camped = so.travelDay({ pace: { name: cap(k), day: p.day, note: p.note } }).quiet ? 'quiet' : 'disturbed'; App().pass('morning'); break; }
      case 'camp': camped = so.campNight().quiet ? 'quiet' : 'disturbed'; App().pass('morning'); break;
      case 'campRest': if (camped === 'disturbed') App().pass(1); camped = ''; return App().restParty('long');
      case 'campShort': camped = ''; return App().restParty('short');
      case 'trip': { const k = so.settings.pace || 'normal', m = +$('soloMiles').value, t = window.Tracker.travelTime(m, k), n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`; if (!m) return $('soloMiles').focus();
        so.add('travel', 'How long is the trip?', `${m} miles at a ${cap(k)} pace: ${[t.days && n(t.days, 'day'), t.hours && n(t.hours, 'hour')].filter(Boolean).join(' and ')} of travel, at 8 hours a day. ${window.Tracker.PACES[k].note}.`); break; }
      case 'fate': so.fate(); break;
      case 'dgn': if (v === 'start') so.dungeonStart(); else so.dungeonStep(v); break;
      case 'cave': so.caveStep(v); break;
      case 'city': so.cityStep(); break;
      case 'wild': so.wildStep(); break;
      case 'addThread': { const n = $('soloThread').value.trim(); if (!n) return $('soloThread').focus(); so.thread('quest', n, ''); break; }
      case 'selThread': selT = selT === v ? '' : v; return App().render();
      case 'story': so.story(v); break;
      case 'mySave': { const t = window.Tracker.tableFromText($('myName').value, $('myLines').value), m = mine(); if (!t) { App().toast('A table needs a name and at least one line.'); return $('myName').focus(); }
        let id = myEd.id; if (!id) { const base = 'my.' + (t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'table'); id = base; for (let i = 2; m[id]; i++) id = `${base}-${i}`; }
        m[id] = t; myEd.id = id; myEd.open = true; App().toast(`Saved <b>${esc(t.name)}</b>: ${t.list.length} line${t.list.length > 1 ? 's' : ''}.`); return App().render(); }
      case 'myDel': delete mine()[myEd.id]; myEd.id = ''; return App().render();
      case 'table': so.logRoll(v, { kind: 'table', title: (so.table(v) || {}).name }); break;
      case 'lootItem': { const n = window.Tracker.lootItem(lootTier(), Object.values(E.ITEMS || {})); held = held || { gp: '', items: [] }; if (!/of your choice$/.test(n)) held.items.push(n); so.add('event', 'Magic item found', n + '.'); break; }
      case 'loot': if (App().state().mode !== 'auto') {   // "I roll": name the dice and leave the rolling to the player
        held = { gp: '', items: [] }; so.add('event', v === 'hoard' ? 'Treasure hoard' : 'Treasure carried', `Roll ${window.Tracker.lootDice(lootTier(), v)}${v === 'hoard' ? '' : lootSet.n > 1 ? `, for ${lootSet.n} monsters` : ''}. Type the gold on the Treasure card.`); break; }
      else { const r = window.Tracker.loot(lootTier(), v, Object.values(E.ITEMS || {}), lootSet.n); held = { gp: r.gp, items: r.items.filter(n => !/of your choice$/.test(n)) };
        so.add('event', v === 'hoard' ? 'Treasure hoard' : `Treasure carried${lootSet.n > 1 ? ` by ${lootSet.n}` : ''}`, r.text); break; }
      case 'lootTake': App().give(Math.max(0, Math.round((+$('lootGp').value || 0) * 100) / 100), held.items); held = null; return App().render();
      case 'book': so.book(v === 'guards' ? 'creatures' : v, { n: +$('bookN').value, last: +$('bookLast').value, stationary: v === 'guards' }); break;
      default: return;
    }
    keep(); App().render();
  }

  document.addEventListener('toggle', ev => { if (ev.target.id === 'myTables') myEd.open = ev.target.open; }, true);
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-solo]'); if (b) act(b.dataset.solo, b.dataset.v); });
  document.addEventListener('change', ev => {
    const t = ev.target, so = s; if (!so) return;
    if (t.id === 'soloOracle') so.settings.oracle = t.value;
    else if (t.id === 'soloKw') so.settings.kwList = t.value;
    else if (t.id === 'myPick') { myEd.id = t.value; myEd.open = true; return App().render(); }
    else if (t.id === 'soloFind') { findQ = t.value; return App().render(); }
    else if (t.id === 'lootTier') { lootSet.tier = t.value; return App().render(); }
    else if (t.id === 'lootGp') { if (held) held.gp = t.value; return; }
    else if (t.id === 'lootN') { lootSet.n = Math.max(1, parseInt(t.value, 10) || 1); return; }
    else if (t.id === 'soloPace') { so.settings.pace = t.value; keep(); return App().render(); }
    else if (t.dataset.threadStatus) { so.updateThread(t.dataset.threadStatus, { status: t.value }); keep(); return App().render(); }
    else if (t.dataset.threadNotes) { so.updateThread(t.dataset.threadNotes, { notes: t.value }); return keep(); }
    else if (/^inf(Name|Att|Int)$/.test(t.id)) { inf[t.id.slice(3).toLowerCase()] = t.value; return App().render(); }
    else if (t.id === 'soloEnv') so.state.world.env = t.value;
    else if (t.id === 'soloTerrain') so.state.world.terrain = t.value;
    else if (t.id === 'soloArea') so.state.world.area = t.value;
    else if (t.id === 'chalNeed' || t.id === 'chalFail') { chalSet[t.id === 'chalNeed' ? 'need' : 'fail'] = Math.max(1, parseInt(t.value, 10) || 3); return; }
    else if (t.id === 'soloTrap') { trapN = t.value; return App().render(); }
    else if (t.id === 'soloTable' && t.value) { so.logRoll(t.value, { kind: 'table', title: (so.table(t.value) || {}).name }); App().render(); }
    else return;
    keep();
  });

  // Monster minds for the Play page's combat: intentions when a fight starts, morale as they are hurt, a suggested action each turn.
  const kept = fn => (...a) => { sync(); const r = fn(solo(), ...a); keep(); return r; };
  const minds = { start: kept((so, es) => so.startCombat(es)), end: kept(so => so.endCombat()), hurt: kept((so, e, n, dead) => so.monsterHurt(e, n, dead)),
    round: kept(so => so.newRound()), turn: kept((so, e, ctx) => so.monsterTurn(e, ctx)), mind: id => solo().mind(id),
    // the player's ruling: set its intention by hand (tag), or it does not flee or surrender after all (stay)
    set: kept((so, id, tag) => { const m = so.mind(id); if (m) Object.assign(m, { tag, text: 'Set by you.' }); }), stay: kept((so, id) => { const m = so.mind(id); if (m) { m.fled = false; m.surrendered = false; } }) };

  window.SoloUI = { render, solo, quick, minds, reload: () => { s = null; last = null; enc = null; follow = {}; held = null; camped = ''; } };   // reload: after Undo, read the stored state again; what was pending (an encounter, treasure, a camp) belongs to the step undone
})();
