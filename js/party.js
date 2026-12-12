// =====================================================================
// PARTY: 1–4 characters. Each member has its own sheet data and a
// control mode: 'player' (you click for them) or 'auto' (simple AI).
// The sheet on screen is always the ACTIVE member; switching saves the
// current sheet and loads the other. Enemies, combat and the log are
// shared by the whole party.
//
// Storage (agreed with the engine thread):
//   localStorage 'soloDndParty' = { version:1, activeId, members:[{ id:'pc-1', control, data }], shared:{...} }
//   localStorage 'soloDndSave'  = the active member's full data (back-compat)
// =====================================================================

const PARTY_KEY = 'soloDndParty';
const MAX_PARTY = 4;
const P = { version: 1, activeId: 'pc-1', members: [], shared: {}, autoMonsters: false };

const activeMember = () => P.members.find(m => m.id === P.activeId);
// Disarmed reminder: P.disarmed = { text, ids: [member ids] }, left by a capture in a scripted campaign (gone now; old parties keep it).
// It is only a reminder: weapons and items still work, and each character's chip is cleared by hand.
const disarmedNote = id => (P.disarmed && (P.disarmed.ids || []).includes(id === undefined ? P.activeId : id) ? (P.disarmed.text || 'Your weapons and packs were taken.') : '');
function clearDisarmed(id) {
  if (id === undefined) id = P.activeId;
  if (!disarmedNote(id)) return false;
  P.disarmed.ids = P.disarmed.ids.filter(x => x !== id); if (!P.disarmed.ids.length) delete P.disarmed;
  const m = memberById(id); logMsg(`🎒 ${m ? memberName(m) : 'The character'} has their gear back: the Disarmed reminder is cleared.`);
  if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); saveData();
  return true;
}
const disarmedChipHTML = id => { const t = disarmedNote(id); return t ? `<span class="chip chip-block disarmed-chip" title="${esc(t)} A reminder only: your weapons and items still work here, so leave them alone until you get them back. Press ✕ when you have your gear again.">⚠️ Disarmed: gear taken<button onclick="clearDisarmed()" title="I have my gear back: clear this reminder" aria-label="I have my gear back: clear this reminder">✕</button></span>` : ''; };
const memberById = id => P.members.find(m => m.id === id);
const isMemberId = id => typeof id === 'string' && id.startsWith('pc-');

// Live data for a member (the active one comes from the screen).
function memberData(m) { return m.id === P.activeId ? (sheetSnap || gatherCharData({ log: false })) : m.data; }
// One redraw reads the sheet once. drawPass(fn) runs a redraw (which only reads, never changes anything)
// with a single copy of the sheet on screen and a single feature profile (FX.hold, js/features-ui.js),
// instead of gathering both again for every name, HP bar and bonus it draws.
let sheetSnap = null;
function drawPass(fn) {
  if (sheetSnap) return fn();
  sheetSnap = gatherCharData({ log: false });
  try { return window.FX && FX.hold ? FX.hold(fn) : fn(); } finally { sheetSnap = null; }
}
function memberName(m) { return memberData(m).name || 'Unnamed'; }
function memberHP(m) { const d = memberData(m); return { hp: parseInt(d.hp) || 0, max: parseInt(d.maxHp) || 0 }; }
function memberDead(m) { return ((memberData(m).deathSaves || {}).failures || 0) >= 3; }
function memberUp(m) { return memberHP(m).hp > 0; }

// Strip shared things before storing a member's own data.
function memberOnly(d) { const c = { ...d }; delete c.enemies; delete c.targetId; delete c.combat; delete c.log; return c; }

function saveParty(activeData) {
  const m = activeMember();
  if (m) m.data = memberOnly(activeData);
  P.shared = { enemies: S.enemies, targetId: S.targetId, combat: S.combat };   // the log has its own key (state.js)
  localStorage.setItem(PARTY_KEY, JSON.stringify(P));
}

// Called on start-up. Returns true if a character was loaded.
function loadParty() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(PARTY_KEY) || 'null'); } catch (e) { raw = null; }
  if (raw && Array.isArray(raw.members) && raw.members.length) {
    Object.assign(P, raw);
    if (window.Spells && Spells.migrateHeld) P.members.forEach(m => { if (m.data) Spells.migrateHeld(m.data.concentration); });   // older saves (js/spellcast.js)
    const m = activeMember() || P.members[0]; P.activeId = m.id;
    applyCharData({ ...m.data, ...(P.shared || {}), log: storedLog((P.shared || {}).log) });
    return true;
  }
  // First run with parties: wrap the existing single save as member pc-1.
  const single = localStorage.getItem(SAVE_KEY);
  // No sheet saved yet, so no choice made yet: monsters play themselves (NP-08). The party save keeps the choice from then on.
  if (!single) P.autoMonsters = true;
  P.members = [{ id: 'pc-1', control: 'player', data: {} }]; P.activeId = 'pc-1';
  if (single) { try { const d = JSON.parse(single); P.members[0].data = memberOnly(d); applyCharData({ ...d, log: storedLog(d.log) }); return true; } catch (e) {} }
  return false;
}

// Show another member's sheet (keeps enemies, combat and the log).
function switchMember(id, quiet = false) {
  if (id === P.activeId || !memberById(id)) return;
  saveNow();                                   // stores the current sheet into the party
  P.activeId = id;
  applyCharData(memberById(id).data, { keepShared: true });
  saveNow();
  if (!quiet) renderRoster();
}
// Run fn with member `id` on the sheet, then put back the member who was there (also when fn throws). Returns what fn returns.
function asMember(id, fn) {
  const back = P.activeId; if (String(id) !== String(back)) switchMember(id, true);
  try { return fn(); } finally { if (String(P.activeId) !== String(back) && memberById(back)) switchMember(back, true); }
}
// ... for each of these members in turn (an id that is gone is skipped), coming back once at the end. Returns fn(member) of each.
function asEach(ids, fn) {
  const back = P.activeId, out = [];
  try { ids.forEach(id => { const m = memberById(id); if (!m) return; if (String(P.activeId) !== String(id)) switchMember(id, true); out.push(fn(m)); }); }
  finally { if (String(P.activeId) !== String(back)) switchMember(back, true); }
  return out;
}

// A party from before the AC box followed Dexterity (js/equipment.js acFollowDex): every member's AC is put right when the
// party loads, not only when a member comes on the sheet. A sheet acFollowDex has seen carries fx.acDex, so this runs once.
function fixPartyAC() {
  const ids = P.members.filter(m => m.id !== P.activeId && !m.summon && m.data && !(m.data.fx && m.data.fx.acDex)).map(m => m.id);
  if (ids.length) asEach(ids, () => {});   // coming on the sheet redraws it, and the redraw puts the AC right
}

// A member who joins mid-fight rolls Initiative and takes a place in the order (this round too, if their count is still to come).
function joinFight(m) {
  const r = die(20), b = memberInitBonus(m), init = r + b;
  S.combat.order.push({ id: m.id, init });
  const cur = S.combat.order[S.combat.turn]; sortOrder(); S.combat.turn = S.combat.order.indexOf(cur);
  return ` They join the fight: Initiative d20(${r}) ${fmtMod(b)} = **${init}**.`;
}
const partySize = () => P.members.filter(m => !m.summon).length;      // summoned creatures (js/summons.js) don't take a place
function addAlly() {
  if (partySize() >= MAX_PARTY) return;
  saveData();
  let n = 1; while (memberById(`pc-${n}`)) n++;
  const lvl = charLevel();
  const m = { id: `pc-${n}`, control: 'player', data: { version: 3, name: `Ally ${P.members.length}`, level: String(lvl), appliedLevel: lvl } };
  P.members.push(m);
  switchMember(m.id);
  const ini = S.combat.active ? joinFight(m) : '';
  showTab('character');
  logMsg(`🧑‍🤝‍🧑 **New ally added.** Build them on the Character tab (species, class, background and scores: features are added as you pick them). Set them to 🤖 Auto in the party bar if you want the computer to play them.${ini}`);
}

// Removing a member doesn't delete them: they go to the saved characters (👥 Characters) and can come back.
function removeMember(id) {
  const m = memberById(id); if (!m || P.members.length <= 1) return;
  if (!confirm(`Remove ${memberName(m)} from the party? They stay in your saved characters (👥 Characters), so you can bring them back.`)) return;
  benchMember(id, true);
}

function setControl(id, control) {
  const m = memberById(id); if (!m) return;
  m.control = control; saveData(); renderRoster();
  logMsg(`${control === 'auto' ? '🤖' : '🎮'} ${memberName(m)} is now ${control === 'auto' ? 'played by the computer' : 'played by you'}.`);
  if (control === 'auto' && S.combat.active && S.combat.order[S.combat.turn]?.id === id) setTimeout(autoPCTurn, 500);
}

// Initiative bonus from saved data (for members not on screen).
function memberInitBonus(m) { return FX.memberInit(m).bonus; }
function memberHasInitAdv(m) { return FX.memberInit(m).adv; }

// --- SAVED CHARACTERS ---
// Every character you made stays in this browser. The party (up to 4) is who is at the table now; the
// rest wait in the saved list under 'soloDndCharacters' = { version:1, chars:[{ id, savedAt, portrait, data }] }.
// A character is in one place only: in the party or in the list. 🧝 New Character moves the character on
// screen to the list (it is never overwritten), and 👥 Characters swaps a saved one back in.
const CHARS_KEY = 'soloDndCharacters';
const newCharId = () => `ch-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
const isRealChar = d => !!(d && d.className);          // a blank sheet or a new ally slot isn't worth keeping
function readSavedChars() {
  try { const r = JSON.parse(localStorage.getItem(CHARS_KEY) || 'null'); return r && Array.isArray(r.chars) ? r.chars.filter(c => c && c.id && c.data && typeof c.data === 'object') : []; }
  catch (e) { return []; }
}
function writeSavedChars(list) { localStorage.setItem(CHARS_KEY, JSON.stringify({ version: 1, chars: list })); }
// The saved list without anyone who is in the party now (a swap writes the list before and after, so a
// page closed halfway leaves a character in both places for a moment, never in neither).
function savedChars() {
  const inParty = new Set(P.members.map(m => memberData(m).charId).filter(Boolean));
  return readSavedChars().filter(c => !inParty.has(c.id));
}
function charSummary(d) {
  // multiclass: "Rogue 3 / Fighter 2" (d.classes, js/multiclass.js)
  const mc = Array.isArray(d.classes) && d.classes.length > 1 ? d.classes.map(c => `${c.className} ${c.level}`).join(' / ') : '';
  const who = [d.race, mc || d.className].filter(Boolean).join(' ');
  return `Level ${clampLevel(d.level)}${who ? ' ' + who : ''}${d.bg ? ` · ${d.bg}` : ''}`;
}
// --- CAMPAIGN LOOT STAYS WITH THE PARTY ---
// Items the campaign handed out (inventory rows with a campaign uid that the linked campaign still holds,
// js/campaignsync.js lootOf) belong to the party, not to one character. When their carrier leaves the table
// they are left out of the copy that goes to the saved characters (keepLoot) and handed to someone who is in
// the party now (giveLoot): the newcomer in that slot, or the first member who stays. Without this they left
// every sheet, the sheet reported them as used up and the campaign dropped them.
const campaignLoot = inv => (window.CampaignSync && CampaignSync.lootOf ? CampaignSync.lootOf(inv) : []);
// Takes the campaign items out of a character's data (a copy on its way to the saved list). Returns them.
function keepLoot(d) {
  const loot = campaignLoot(d && d.inventory);
  if (loot.length) d.inventory = d.inventory.filter(i => !loot.includes(i));
  return loot;
}
// Hands campaign items to a member (the sheet on screen when it is theirs). An item they already carry (same
// campaign uid) is left alone, so this is safe to call twice. Charges stay with the item; Attunement is the
// previous carrier's and does not pass on. Returns the rows that were added.
function giveLoot(loot, m = activeMember()) {
  if (!Array.isArray(loot) || !loot.length || !m) return [];
  const onScreen = m.id === P.activeId;
  if (!onScreen) m.data = m.data || {};
  const inv = (onScreen ? S.inventory : m.data.inventory) || [];
  const have = new Set(inv.filter(i => i && i.campaign).map(i => i.campaign));
  const add = loot.filter(i => i && i.campaign && !have.has(i.campaign)).map(i => { const c = { ...i, id: newId() }; delete c.attuned; return c; });
  if (!add.length) return add;
  if (onScreen) { S.inventory = inv.concat(add); if (typeof renderInventory === 'function') renderInventory(); }
  else m.data.inventory = inv.concat(add);
  return add;
}
const lootNote = (given, who) => (given && given.length ? `🎒 The party's loot from the campaign stays with the party: **${who || 'Unnamed'}** now carries ${given.map(i => i.name).join(', ')}.` : '');
// Puts the character on screen into the saved list (replacing its older copy). Returns its entry, or null for a blank sheet.
// The party's campaign loot is not saved with them: the caller hands it on (campaignLoot(S.inventory) before, giveLoot after).
function stashActiveCharacter() {
  const d = memberOnly(gatherCharData({ log: false }));
  keepLoot(d);
  if (!isRealChar(d)) return null;
  if (!d.charId) d.charId = S.charId = newCharId();
  const entry = { id: d.charId, savedAt: Date.now(), portrait: (P.portraits || {})[P.activeId] || null, data: d };
  writeSavedChars([entry, ...readSavedChars().filter(c => c.id !== entry.id)]);
  return entry;
}
const swapBlock = () => (S.combat.active ? 'Finish the fight first: characters can\'t be swapped in the middle of combat.' : '');
// Shows a saved character on the sheet in place of the one on screen, which goes to the saved list.
function playSavedCharacter(cid) {
  const why = swapBlock(); if (why) { logMsg(`🚫 ${why}`); return false; }
  const pick = savedChars().find(c => c.id === cid); if (!pick) return false;
  let loot = [];
  try {
    saveNow();
    loot = campaignLoot(S.inventory);                // the party's campaign items stay in this slot
    const old = stashActiveCharacter();              // the list now holds both
    P.portraits = P.portraits || {};
    if (pick.portrait) P.portraits[P.activeId] = pick.portrait; else delete P.portraits[P.activeId];
    applyCharData({ ...pick.data, charId: pick.id }, { keepShared: true });
    const given = giveLoot(loot);
    saveNow();                                       // the party now holds the picked one
    writeSavedChars(readSavedChars().filter(c => c.id !== pick.id));
    renderAll(); renderRoster();
    logMsg(`👥 **${pick.data.name || 'Unnamed'}** is on the sheet (${charSummary(pick.data)}).${old ? ` ${old.data.name || 'The previous character'} is in your saved characters.` : ''}`);
    if (given.length) logMsg(lootNote(given, pick.data.name));
    return true;
  } catch (err) {
    console.error(err);
    try { giveLoot(loot); } catch (e) { console.error(e); }   // whoever is on the sheet now, the loot is not lost
    alert('Could not swap characters: ' + err.message); return false;
  }
}
// Adds a saved character to the party as another member (up to 4).
function addSavedToParty(cid) {
  if (partySize() >= MAX_PARTY) return false;
  const pick = savedChars().find(c => c.id === cid); if (!pick) return false;
  saveNow();
  let n = 1; while (memberById(`pc-${n}`)) n++;
  P.members.push({ id: `pc-${n}`, control: 'player', data: memberOnly({ ...pick.data, charId: pick.id }) });
  if (pick.portrait) { P.portraits = P.portraits || {}; P.portraits[`pc-${n}`] = pick.portrait; }
  switchMember(`pc-${n}`);
  const ini = S.combat.active ? joinFight(memberById(`pc-${n}`)) : '';
  saveNow();
  writeSavedChars(readSavedChars().filter(c => c.id !== pick.id));
  renderAll(); renderRoster();
  logMsg(`🧑‍🤝‍🧑 **${pick.data.name || 'Unnamed'}** joined the party from your saved characters.${ini}`);
  return true;
}
function deleteSavedCharacter(cid) {
  const pick = readSavedChars().find(c => c.id === cid); if (!pick) return false;
  if (!confirm(`Delete ${pick.data.name || 'this character'} (${charSummary(pick.data)}) for good? Export a save first if you might want them back.`)) return false;
  writeSavedChars(readSavedChars().filter(c => c.id !== cid));
  return true;
}
// A member leaves the party for the saved list (instead of being deleted).
function benchMember(id, evenInCombat = false) {
  const m = memberById(id); if (!m || P.members.length <= 1) return false;
  const why = evenInCombat ? '' : swapBlock(); if (why) { logMsg(`🚫 ${why}`); return false; }
  saveNow();
  const d = { ...memberData(m) };
  const loot = keepLoot(d);                          // the party's campaign items stay with the party
  if (isRealChar(d)) {
    if (!d.charId) d.charId = newCharId();
    const entry = { id: d.charId, savedAt: Date.now(), portrait: (P.portraits || {})[id] || null, data: memberOnly(d) };
    writeSavedChars([entry, ...readSavedChars().filter(c => c.id !== entry.id)]);
  }
  if (id === P.activeId) switchMember(P.members.find(x => x.id !== id).id, true);
  P.members = P.members.filter(x => x.id !== id);
  if (P.portraits) delete P.portraits[id];
  S.combat.order = S.combat.order.filter(o => o.id !== id);
  const heir = P.members[0], given = giveLoot(loot, heir);   // the first member who stays (where the campaign puts unheld items too)
  saveNow(); renderAll(); renderRoster();
  logMsg(`👋 ${d.name || 'Unnamed'} left the party${isRealChar(d) ? ' and waits in your saved characters' : ''}.`);
  if (given.length) logMsg(lootNote(given, memberName(heir)));
  return true;
}
// The 👥 Characters window: the party, the saved characters, and a way to make a new one.
function openCharacters() {
  const face = (name, portrait) => portrait && /^data:image\//.test(portrait) ? `<img src="${esc(portrait)}" alt="">` : esc(portrait || initialsOf(name || '?') || '?');
  const row = (name, portrait, sub, btns, cls = '') => `<div class="char-row ${cls}"><div class="char-face">${face(name, portrait)}</div>
    <div class="char-who"><strong>${esc(name || 'Unnamed')}</strong><div class="muted">${esc(sub)}</div></div><div class="char-btns">${btns}</div></div>`;
  const why = swapBlock(), full = partySize() >= MAX_PARTY;
  const party = P.members.map(m => {
    const d = memberData(m), on = m.id === P.activeId, h = memberHP(m);
    return row(d.name, (P.portraits || {})[m.id], `${charSummary(d)}${h.max ? ` · HP ${h.hp}/${h.max}` : ''}`,
      (on ? '<span class="muted">on the sheet</span>' : `<button class="mini-btn primary" data-act="view" data-id="${m.id}">View</button>`) +
      (P.members.length > 1 ? `<button class="mini-btn ghost" data-act="bench" data-id="${m.id}" ${why ? 'disabled' : ''} title="Leaves the party and waits in your saved characters">To saved</button>` : ''), on ? 'on' : '');
  }).join('');
  const saved = savedChars().map(c => row(c.data.name, c.portrait, charSummary(c.data),
    `<button class="mini-btn primary" data-act="play" data-id="${esc(c.id)}" ${why ? 'disabled' : ''} title="Swap with the character on the sheet (who is kept here)">Play</button>` +
    `<button class="mini-btn" data-act="join" data-id="${esc(c.id)}" ${full ? 'disabled' : ''} title="${full ? 'The party already has 4 characters' : 'Add to the party as another member'}">＋ Party</button>` +
    `<button class="mini-btn ghost" data-act="del" data-id="${esc(c.id)}" title="Delete for good" aria-label="Delete for good">🗑</button>`)).join('');
  openModal('👥 Characters', `<div class="char-list">
    <div class="section-label" style="margin-top:0;">IN THE PARTY</div>${party}
    <div class="section-label">SAVED CHARACTERS <span class="muted">(kept in this browser)</span></div>
    ${saved || '<div class="muted" style="margin-bottom:8px;">None yet. When you make a new character, the one on the sheet is kept here so you can switch back.</div>'}
    ${why ? `<div class="muted" style="margin:6px 0;">${esc(why)}</div>` : ''}
    <div class="inline-group" style="margin-top:12px;"><button class="bld-open" data-act="new" style="flex:2;">🧝 New character</button><button data-act="close" style="flex:1;">Close</button></div></div>`);
  document.querySelectorAll('#modalContent [data-act]').forEach(b => b.onclick = () => {
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'close') return closeModal();
    if (act === 'new') { closeModal(); return Builder.open(); }
    if (act === 'view') { closeModal(); switchMember(id); if (typeof showTab === 'function') showTab('character'); return; }
    if (act === 'play') { closeModal(); if (playSavedCharacter(id) && typeof showTab === 'function') showTab('character'); return; }
    if (act === 'join') { closeModal(); if (addSavedToParty(id) && typeof showTab === 'function') showTab('character'); return; }
    if (act === 'bench') { if (benchMember(id)) openCharacters(); else closeModal(); return; }
    if (act === 'del') { if (deleteSavedCharacter(id)) openCharacters(); return; }
  });
}
// The 👥 Characters button, beside 🧝 New Character on the Character tab (added here so index.html needs no change).
document.addEventListener('DOMContentLoaded', () => {
  const at = document.querySelector('#tab-character .bld-open'), host = document.querySelector('#tab-character .char-tools');
  if ((!at && !host) || $('btnCharacters')) return;
  const b = document.createElement('button');
  b.id = 'btnCharacters'; b.className = 'mini-btn'; b.textContent = '👥 Characters'; b.title = 'Switch between the characters you have made, or add one to the party';
  b.onclick = openCharacters;
  if (at) at.insertAdjacentElement('afterend', b); else host.appendChild(b);
});

// --- ROSTER UI ---
// UI-04: a card per party member. The one on screen is the open card (#pcDetail, drawn by js/play.js); the others sit
// above and below it in party order, each a button that brings that member on screen.
const controlWord = m => (m.control === 'auto' ? 'the computer plays' : 'you play');
function modeButton(m, d) {
  return `<button class="member-mode" onclick="setControl('${m.id}', '${m.control === 'auto' ? 'player' : 'auto'}')" title="${m.control === 'auto' ? 'Auto: the computer plays this character. Click for Player.' : 'Player: you play this character. Click for Auto.'}" aria-label="${esc(d.name || 'Unnamed')}: ${controlWord(m)}. Switch">${m.control === 'auto' ? 'computer plays' : 'you play'}</button>`;
}
function renderRoster() {
  const el = $('partyRoster'); if (!el) return;
  const current = S.combat.active ? S.combat.order[S.combat.turn]?.id : null;
  const card = m => {
    const d = memberData(m); const { hp, max } = memberHP(m);
    const pct = max ? Math.max(0, Math.min(100, Math.round(100 * hp / max))) : 0;
    const what = [d.className ? `${d.className} ${d.level || 1}` : '', controlWord(m)].filter(Boolean).join(', ');
    return `<div class="member ${current === m.id ? 'turn' : ''} ${memberDead(m) ? 'dead' : hp <= 0 && max ? 'down' : ''}">
      <button class="member-face" onclick="switchMember('${m.id}')" aria-label="${esc(d.name || 'Unnamed')}, ${esc(what)}, ${hp} of ${max} hit points. Show on screen"><span class="portrait sm" aria-hidden="true">${esc(initialsOf(d.name || '?'))}</span><span class="member-who"><b>${esc(d.name || 'Unnamed')}</b><span class="muted">${esc(d.className ? `${d.className} ${d.level || 1}` : 'No class yet')}</span></span></button>
      <div class="member-bar"><div class="member-hp" aria-hidden="true"><div style="width:${pct}%"></div></div><span class="member-hpn">${hp} / ${max}</span></div>
      ${modeButton(m, d)}
    </div>`;
  };
  const i = Math.max(0, P.members.findIndex(m => m.id === P.activeId));
  setHTML($('partyBefore'), P.members.slice(0, i).map(card).join(''));
  setHTML(el, P.members.slice(i + 1).map(card).join('') + (partySize() < MAX_PARTY ? `<button class="member-add" onclick="addAlly()" title="Add an ally (up to 4 characters)">Add a party member</button>` : ''));
  const me = P.members[i];
  if (me) setHTML($('playMode'), modeButton(me, memberData(me)));
  const det = $('pcDetail'); if (det) det.classList.toggle('turn', current === me?.id);
}

// --- AUTO TURNS ---
let autoTimer = null;
function endTurnSoon(ms = 900) { clearTimeout(autoTimer); autoTimer = setTimeout(() => { if (S.combat.active) nextTurn(); }, ms); }

// Simple AI for an Auto party member (the member is already on screen).
function autoPCTurn() {
  if (!S.combat.active) return;
  const m = activeMember(); if (!m || m.control !== 'auto') return;
  const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0;
  if (hp <= 0) { if (!memberDead(m) && (S.deathSaves.successes || 0) < 3) rollDeathSave(); endTurnSoon(); return; }   // a Stable character rolls nothing
  const who = $('charName').value || 'Ally';
  let r = pcRestrictions();
  if (r.blocked.action && r.blocked.bonus) { logMsg(`🤖 ${who} can't act (${r.blocked.action}) and loses the turn.`); endTurnSoon(); return; }
  if (isOn(S.conditions.prone) && !r.blocked.standUp) {
    standUp(true);
    if (!isOn(S.conditions.prone) && window.Battle && Battle.turn) { const t = Battle.turn(); t.move = (t.move || 0) + Math.ceil(Battle.speedNow() / 2); t.runFrom = t.move; }   // half its Speed, as the Stand up button (js/battle.js)
    r = pcRestrictions();
  }
  // Features: Rage, Second Wind, Hunter's Mark, Extra Attack, Action Surge, Flurry of Blows... (js/features-ui.js)
  if (window.FX && FX.autoTurn(r)) { endTurnSoon(); return; }

  if (!r.blocked.bonus) {
    // Heal if low (features that roll healing, e.g. Second Wind)
    const healer = S.trackers.find(t => t.heals && !t.pool && t.roll && t.used < t.max);
    if (healer && hp < max * 0.4) useFeature(healer.id);
    // Switch on Rage-type features if available
    const rage = S.trackers.find(t => t.toggleEffects && t.endsOn === 'combat' && !t.isToggledOn && t.max > 0 && t.used < t.max);
    if (rage) toggleTrackerState(rage.id);
  }

  // Only targets this creature may attack (never its charmer).
  const allowed = S.enemies.filter(e => e.hp > 0 && !(window.KnockOut && KnockOut.is(e)) && canAttackTarget(r, e.id));     // not a foe that was knocked out (js/knockout.js)
  if (!allowed.some(e => String(e.id) === String(S.targetId))) S.targetId = allowed[0]?.id || null;
  if (r.blocked.action || r.blocked.attack || !S.targetId) {
    logMsg(`🤖 ${who} ${r.blocked.action ? `can't take actions (${r.blocked.action})` : !S.targetId && S.enemies.some(e => e.hp > 0) ? 'has no foe it is willing to attack' : r.blocked.attack ? `can't attack (${r.blocked.attack})` : 'has no target'}${r.blocked.action ? '' : ' and takes the Dodge action'}.`);
    renderEnemies(); endTurnSoon(); return;
  }
  renderEnemies();
  const weapons = (window.Equip ? Equip.usable() : S.weapons).filter(w => weaponsInHand(w) > 0).sort((a, b) => weaponToHit(b) - weaponToHit(a));   // not the ones that were all thrown
  const attacks = S.trackers.some(t => t.name === 'Extra Attack') ? 2 : 1;
  const pick = autoAttackChoice(weapons[0] || null);
  if (pick && pick.weapon) {
    for (let i = 0; i < attacks && currentTarget(); i++) rollAttack(pick.weapon.id);
  } else if (pick && pick.cantrip && currentTarget()) autoCastCantrip(pick.cantrip);
  else logMsg(`🤖 ${$('charName').value || 'Ally'} takes the Dodge action.`);
  endTurnSoon();
}

// The damage cantrips an Auto character can roll: one with damage typed on the sheet, or one the spell list knows the dice of
// (a cantrip added from the list with the damage box left empty counts too). save: its target rolls a save, so no attack
// roll is made; melee: a melee spell attack (Shocking Grasp); otherwise a ranged spell attack.
function autoDamageCantrips() {
  const SPx = window.Spells && Spells.info ? Spells : null;
  return S.spells.filter(s => !spellLevelNum(s.level)).map(s => {
    const i = SPx ? SPx.info(s) : null, dice = !!(i && i.damage && i.damage.length);
    if (!s.damage && !dice) return null;
    const save = !!(i && !i.attack && i.save && dice), melee = !!(i && i.attack === 'melee');
    return { spell: s, save, melee, ranged: !save && !melee };
  }).filter(Boolean);
}
// What an Auto character attacks with: { weapon } or { cantrip } (null: nothing to attack with).
// weapon: the weapon its turn would use (null when it has none in hand); without one it casts a damage cantrip.
// A ranged attack roll with a foe within 5 ft has Disadvantage (js/range.js), so next to a foe it doesn't shoot when it
// has something better: a melee weapon in hand, then a cantrip the target saves against (no attack roll), then a melee
// spell attack. With none of those it shoots anyway. It may turn on the foe next to it to do so.
function autoAttackChoice(weapon) {
  const RG = window.Range && Range.threats ? Range : null, t = currentTarget();
  const reaches = c => !RG || !RG.spellCheck || !t || RG.spellCheck(c.spell, t).ok;
  const cantrips = autoDamageCantrips();
  // without a weapon: the first cantrip on the sheet that reaches the target from here, else the first one
  const first = cantrips.find(reaches) || cantrips[0] || null;
  const pick = weapon ? { weapon } : first ? { cantrip: first.spell } : null;
  if (!pick || !RG || !S.combat.active) return pick;
  const shoots = weapon ? weapon.range === 'ranged' : first.ranged;
  const threats = RG.threats(); if (!shoots || !threats.length) return pick;
  const res = pcRestrictions(), near = threats.filter(e => canAttackTarget(res, e.id)).sort((a, b) => a.hp / (a.maxHp || 1) - b.hp / (b.maxHp || 1));
  const who = $('charName').value || 'Ally';
  const turnOn = why => { if (!near.some(e => String(e.id) === String(S.targetId))) S.targetId = near[0].id; logMsg(`🤖 ${who} has ${near.length > 1 ? 'foes' : near[0].name} within 5 ft: ${why} (a ranged attack would have Disadvantage).`); };
  const melee = (window.Equip ? Equip.usable() : S.weapons).filter(w => w.range !== 'ranged' && weaponsInHand(w) > 0).sort((a, b) => weaponToHit(b) - weaponToHit(a))[0];
  if (melee && near.length) { turnOn(`${melee.name} instead of ${weapon ? weapon.name : first.spell.name}`); return { weapon: melee }; }
  const sv = cantrips.find(c => c.save && reaches(c)) || (near.length ? cantrips.find(c => c.save) : null);
  if (sv) {
    if (!reaches(sv)) S.targetId = near[0].id;
    logMsg(`🤖 ${who} has ${threats.length > 1 ? 'foes' : threats[0].name} within 5 ft: ${sv.spell.name}, which needs no attack roll (a ranged attack would have Disadvantage).`);
    return { cantrip: sv.spell };
  }
  const touch = cantrips.find(c => c.melee);
  if (touch && near.length) { turnOn(`${touch.spell.name} instead of ${weapon ? weapon.name : first.spell.name}`); return { cantrip: touch.spell }; }
  return pick;
}
// An Auto character's cantrip at the current target: it walks into the spell's range first when its movement covers it.
function autoCastCantrip(spell) {
  const t = currentTarget(); if (!t) return false;
  if (window.Range && Range.autoSpellReach && S.enemies.includes(t) && !Range.autoSpellReach(spell, t)) return false;
  rollSpellAttackAndDamage(spell); return true;
}

// Auto PC casting a damage cantrip. It is rolled the way the player's own cast is (castSpell, js/spellcast.js):
// Advantage from features (advSources 'attack_spell': Innate Sorcery...), Bless/Bane dice (r.extra), the reroll and
// natural-1 code (spellAttackOutcome, js/magic.js), dice that scale with character level, one attack per beam
// (Eldritch Blast), and feature damage (FX.spellDamageBonus: Agonizing Blast, Potent Spellcasting...).
// A cantrip the spell list knows as a saving-throw spell (Sacred Flame...) has the target roll its save instead.
// A spell the list doesn't know is rolled from the damage typed on the sheet, as a ranged spell attack.
function rollSpellAttackAndDamage(spell) {
  const ab = $('spellAbility').value; let target = currentTarget(); if (!ab || !target) return;
  const SPx = window.Spells && Spells.info && Spells.rollDamage ? Spells : null;
  const i = SPx ? SPx.info(spell) : null;
  const hasDice = !!(i && i.damage && i.damage.length);
  // damage for one hit: the spell list's dice (scaled) when it has them, else what was typed; then the feature bonus
  const damage = crit => {
    if (hasDice) return SPx.rollDamage(i, 0, spell, crit);
    const d = rollDice(spell.damage, crit), xb = window.FX && FX.spellDamageBonus ? FX.spellDamageBonus(spell, 0) : null;
    return xb && xb.amount && !xb.heal ? { total: Math.max(0, d.total + xb.amount), text: `${d.text} + +${xb.amount} (${xb.why})` } : d;
  };
  if (i && !i.attack && i.save && hasDice && SPx.enemySave) {
    const d = damage(false), sv = SPx.enemySave(target, i.save, spellDC(), 'damage');
    const amt = sv.ok ? (i.saveHalf ? Math.floor(d.total / 2) : 0) : d.total;
    logMsg(`✨ **${spell.name}** → ${target.name}\n${sv.line}\nDamage: ${d.text} = **${d.total}**${i.saveHalf ? ' (half on a success)' : ''}${amt ? `\n${damageEnemyTyped(target, amt, d.byType, { spell: true, magical: true })}` : ''}`);
    return;
  }
  const bonus = profBonus() + abilMod(ab) + spellAtkBonus();
  const L = charLevel(), beams = i && i.cantripBeams ? 1 + (L >= 5) + (L >= 11) + (L >= 17) : 1;
  const ranged = i && i.attack ? i.attack === 'ranged' : true;
  for (let n = 0; n < beams; n++) {
    if (n && !(target = currentTarget())) {            // the last beam dropped it: the next one goes to another foe
      const res = pcRestrictions(), next = S.enemies.find(e => e.hp > 0 && canAttackTarget(res, e.id));
      if (!next) break;
      S.targetId = next.id; target = next;
    }
    const reasons = advSources('attack_spell');
    const r = d20Test('attack', ab, { adv: reasons.length > 0, reasons, target, ranged });
    const extra = (r.extra && r.extra.total) || 0;       // Bless, Bane...
    const total = r.roll + bonus + extra - r.penalty;
    // a miss can still be turned around by the caster's own rerolls and bonuses, as with a weapon (js/magic.js)
    const o = spellAttackOutcome(r, total, parseInt(target.ac));
    const verdict = o.hit ? (o.crit ? '**CRITICAL HIT**' : '**HIT**') : '**MISS**';
    let msg = `✨ **${spell.name}**${beams > 1 ? ` (beam ${n + 1})` : ''} → ${target.name}: d20${r.raw} ${fmtMod(bonus)}${extra ? r.extra.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}** vs AC ${target.ac}${o.note ? '' : `: ${verdict}`}${r.notes.length ? `\n*${r.notes.join('; ')}*` : ''}${o.note ? `\n*${o.note}*\n${verdict}` : ''}`;
    if (o.hit) { const d = damage(o.crit); msg += `\nDamage: ${d.text} = **${d.total}**\n${damageEnemyTyped(target, d.total, d.byType, { spell: true, magical: true })}`; }   // its type against the foe's Resistances (js/situations.js)
    logMsg(msg);
  }
}

// A Prone foe stands up on its turn: half its Speed is spent (the move budget js/range.js keeps for this turn).
function foeStandsUp(e) {
  delete e.conditions.prone;
  if (window.Range && Range.foeSpend) Range.foeSpend(e, Math.ceil(Range.foeSpeed(e) / 2));
  logMsg(`👹 ${e.name} stands up (uses half its Speed).`);
}
// Auto-play for monsters: attack a random conscious party member with the first attack, or all its Multiattack makes.
function autoMonsterTurn(e) {
  if (!S.combat.active || !e || e.hp <= 0) { endTurnSoon(); return; }
  const r = enemyRestrictions(e);
  if (r.blocked.action && r.blocked.bonus) { logMsg(`👹 ${e.name} can't act (${r.blocked.action}).`); endTurnSoon(); return; }
  if (isOn(e.conditions?.prone) && !r.blocked.standUp) { foeStandsUp(e); renderEnemies(); saveData(); }
  if (r.blocked.action || r.blocked.attack) { logMsg(`👹 ${e.name} can't attack (${r.blocked.action || r.blocked.attack}).`); endTurnSoon(); return; }
  if (window.Monsters && Monsters.shakeAwake && Monsters.shakeAwake(e)) { endTurnSoon(1100); return; }   // wakes an ally from a hero's Sleep (js/monsters.js)
  let targets = P.members.filter(m => memberUp(m) && canAttackTarget(r, m.id));
  if (!targets.length && P.members.some(m => memberUp(m))) {
    const w = P.members.filter(m => memberUp(m)).map(m => (r.cantAttackWhy || {})[m.id]).find(Boolean);     // Blink, Confusion (js/spellrules.js); none: a charm
    logMsg(w ? `👹 ${e.name} can't attack: ${w}. It holds its turn.` : `👹 ${e.name} won't attack its charmer and holds its turn.`); endTurnSoon(); return;
  }
  // Hidden characters (js/hide.js): it attacks someone it can see; when everyone is hidden from it, its action is a Search
  if (window.Hide && targets.length) { const seen = Hide.seenBy(e, targets); if (!seen.length) { Hide.search(e.id); endTurnSoon(1100); return; } targets = seen; }
  if (window.Monsters) targets = Monsters.spare(targets);      // not a hero its own side put to sleep, while there is another
  // Held by a character (js/grapple.js): it breaks free with its action, or fights the one holding it
  if (window.Grapple && targets.length) { if (Grapple.foeTurn(e)) { endTurnSoon(1100); return; } targets = Grapple.targetsFor(e, targets); }
  if (targets.length && !(e.attacks || []).length && window.Monsters && Monsters.autoBefore(e, targets, targets[0].id)) { endTurnSoon(1400); return; }   // no attack rolls, but a save ability
  if (targets.length && !(e.attacks || []).length && window.Monsters && Monsters.idle && Monsters.idle(e)) { endTurnSoon(1100); return; }   // no attack rolls: what its stat block has instead (a Shrieker's Shriek)
  if (!targets.length || !(e.attacks || []).length) { logMsg(`👹 ${e.name} ${targets.length ? 'has no attacks listed and holds its turn' : 'stands over the fallen party'}.`); endTurnSoon(); return; }
  // attached to a hero and its attach rules out every attack (a Stirge): a save ability first, then its drain action or it holds on (js/monsters.js)
  const on = window.Monsters && Monsters.attachedOnly ? Monsters.attachedOnly(e, targets) : null;
  if (on) { const pre = Monsters.autoBefore(e, targets, on[0].id); if (!(pre && pre.action)) Monsters.attachedTurn(e); endTurnSoon(1400); return; }
  const t = targets[Math.floor(Math.random() * targets.length)];
  // a ready breath weapon or other save ability comes first (js/monsters.js)
  const pre = window.Monsters ? Monsters.autoBefore(e, targets, t.id) : null;
  if (pre && pre.action) { endTurnSoon(1400); return; }
  let n = 1; if (window.Monsters) { n = Monsters.routine(e, 0, targets, t.id, pre); Monsters.autoAfter(e, targets, t.id); } else enemyAttack(e.id, 0, t.id);
  endTurnSoon(1100 * Math.max(1, n));
}
function setAutoMonsters(on) {
  P.autoMonsters = on; saveData();
  const o = S.combat.order[S.combat.turn];
  if (on && S.combat.active && o && !isMemberId(o.id) && !(window.Battle && Battle.acted && Battle.acted(o.id))) autoMonsterTurn(S.enemies.find(e => e.id === o.id));
}

// --- PARTY RESTS ---
// partyResting: each sheet rests in turn, one rest for all (js/spellcast.js: a lone rest's hours pass for the others too)
let partyResting = false;
// No rest in the middle of a fight (2024: combat interrupts a rest): end the fight first
const restInFight = kind => { if (!S.combat || !S.combat.active) return false; logMsg(`🚫 No ${kind} Rest during a fight: end the fight first.`); return true; };
async function partyShortRest() {
  if (restInFight('Short')) return;
  const start = P.activeId;
  partyResting = true;
  try { for (const m of [...P.members]) { switchMember(m.id, true); await takeShortRest(); } } finally { partyResting = false; }
  switchMember(start, true); renderAll();
}
function partyLongRest() {
  if (restInFight('Long')) return;
  const start = P.activeId;
  partyResting = true;
  try { P.members.forEach(m => { switchMember(m.id, true); takeLongRest(); }); } finally { partyResting = false; }
  switchMember(start, true); renderAll();
}

// --- EXPORT / IMPORT PARTY ---
// The party plus the shared log, in one object (the log is saved under its own key).
function partyWithLog() { return { ...P, shared: { ...P.shared, log: $('log').innerHTML } }; }
function exportParty() {
  saveNow();
  downloadFile('Party_Export.json', JSON.stringify(partyWithLog(), null, 2));
}
// True for a file made by Export Whole Party (a party, not one character).
const isPartyFile = d => !!d && typeof d === 'object' && Array.isArray(d.members);
// Load a whole party from an Export Whole Party file: every character, the enemies, the fight in
// progress and the log. It replaces the party on screen (after asking). Returns true when it loaded.
// With a campaign linked, the campaign's loot stays with the party (as when one character is swapped): each
// item the loaded party does not carry goes to the member in the same slot, or the first one. Without this the
// items left every sheet, were reported as used up and the campaign dropped them. The loaded party is then
// brought up to the campaign at once (js/campaignsync.js).
// Summoned creatures (js/summons.js) don't come along from a party file.
function importPartyData(raw, fileName) {
  if (!isPartyFile(raw)) throw new Error("this isn't a party file (use Import Save for a single character)");
  const seen = new Set();
  const members = raw.members.filter(m => m && typeof m === 'object' && m.data && typeof m.data === 'object' && !m.summon).slice(0, MAX_PARTY).map(m => {
    let id = /^pc-\d+$/.test(m.id) && !seen.has(m.id) ? m.id : null;
    if (!id) { let n = 1; while (seen.has(`pc-${n}`) || raw.members.some(x => x && x.id === `pc-${n}`)) n++; id = `pc-${n}`; }
    seen.add(id);
    return { ...m, id, control: m.control === 'auto' ? 'auto' : 'player', data: memberOnly(m.data) };
  });
  if (!members.length) throw new Error('the file has no characters in it');
  const names = members.map(m => m.data.name || 'Unnamed').join(', ');
  if (!confirm(`Load the party from ${fileName || 'this file'} (${names})?\nIt replaces the party, enemies and log on screen now. Export first if you want to keep them.`)) return false;
  clearTimeout(autoTimer);
  if ($('modalOverlay') && $('modalOverlay').style.display === 'flex') closeModal();
  // the campaign items on the sheets now, with the slot that carries each
  const loot = []; let linkedTo = null;
  try {
    P.members.forEach(m => campaignLoot(m.id === P.activeId ? S.inventory : (m.data || {}).inventory).forEach(i => loot.push({ slot: m.id, item: i })));
    linkedTo = (JSON.parse(localStorage.getItem('soloDndCampaignParty') || 'null') || {}).module || null;
  } catch (e) { console.warn(e); }
  const shared = raw.shared && typeof raw.shared === 'object' ? raw.shared : {};
  Object.keys(P).forEach(k => delete P[k]);
  Object.assign(P, { version: 1, activeId: 'pc-1', shared: {}, autoMonsters: false }, raw, { members,
    shared: { enemies: Array.isArray(shared.enemies) ? shared.enemies : [], targetId: shared.targetId || null, combat: shared.combat && typeof shared.combat === 'object' ? shared.combat : null } });
  // a party file from another adventure than the one this browser's campaign is running links like a new party
  // (its counters and its loot ledger position belong to that other campaign)
  if (linkedTo && P.campaignModule && P.campaignModule !== linkedTo) ['campaignModule', 'campaignRev', 'campaignSeq', 'campaignEpoch', 'campaignTime', 'restAhead', 'usedItems'].forEach(k => delete P[k]);
  // a party that was never linked to the running campaign takes its purse: the sheets' coins are matched to it once
  // (engine/bridge.js 7.), so sheet gold and the campaign purse agree
  delete P.takePurse; if (linkedTo && !P.campaignModule) P.takePurse = true;
  const m = activeMember() || P.members[0]; P.activeId = m.id;
  applyCharData({ ...m.data, ...P.shared, log: typeof shared.log === 'string' ? shared.log : '' });
  const given = [];
  if (loot.length) {
    const have = new Set();
    P.members.forEach(x => ((x.id === P.activeId ? S.inventory : (x.data || {}).inventory) || []).forEach(i => { if (i && i.campaign) have.add(i.campaign); }));
    loot.forEach(l => { if (have.has(l.item.campaign)) return; have.add(l.item.campaign); const to = memberById(l.slot) || P.members[0]; giveLoot([l.item], to).forEach(i => given.push({ item: i, to })); });
  }
  // a fight in the file whose turn order names someone who isn't there can't go on
  if (S.combat.active && !(Array.isArray(S.combat.order) && S.combat.order.length && S.combat.order.every(o => o && (isMemberId(o.id) ? memberById(o.id) : S.enemies.some(x => x.id === o.id))))) S.combat = { active: false, round: 0, turn: 0, order: [] };
  logDirty = true;                       // the log on screen is new: store it with this save
  saveNow();
  renderAll(); renderRoster();
  logMsg(`📂 **Loaded party:** ${names}${fileName ? ` (${fileName})` : ''}.`);
  fixPartyAC();
  P.members.forEach(x => { const mine = given.filter(g => g.to === x).map(g => g.item); if (mine.length) logMsg(lootNote(mine, memberName(x))); });
  // with a campaign linked, the loaded party takes the campaign's state now, not at the next campaign action
  if (window.CampaignSync && CampaignSync.sync) { try { CampaignSync.sync('party loaded'); } catch (e) { console.error(e); } }
  return true;
}
function importParty(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    try { importPartyData(JSON.parse(ev.target.result), file.name); }
    catch (err) { alert('Import failed: ' + err.message); }
    e.target.value = '';
  };
  r.readAsText(file);
}
function importAsAlly(e) {
  const file = e.target.files[0]; if (!file) return;
  if (partySize() >= MAX_PARTY) { alert('The party already has 4 characters.'); e.target.value = ''; return; }
  const r = new FileReader();
  r.onload = ev => {
    try {
      const d = JSON.parse(ev.target.result);
      const bad = charFileError(d); if (bad) throw new Error(bad);
      saveData();
      let n = 1; while (memberById(`pc-${n}`)) n++;
      P.members.push({ id: `pc-${n}`, control: 'player', data: memberOnly(d) });
      switchMember(`pc-${n}`);
      const ini = S.combat.active ? joinFight(memberById(`pc-${n}`)) : '';     // mid-fight: a place in the order, like an ally added by hand
      logMsg(`🧑‍🤝‍🧑 **${d.name || 'Ally'}** joined the party from ${file.name}.${ini}`);
    } catch (err) { alert('Import failed: ' + err.message); }
    e.target.value = '';
  };
  r.readAsText(file);
}

// --- COMPLETE BACKUP ---
// One file with everything this app keeps in the browser: every localStorage key of SoloPlay and the Adventure
// page (characters, party, fight, log, journal, maps, campaign progress, solo journal, settings) and the map
// pictures from IndexedDB soloDndMap/files. Restoring puts all of it back and reloads the page.
// { kind:'soloDndBackup', version:1, savedAt, storage:{ key: string }, pictures:{ key: dataURL } }
// Import Save and New Ally take one character's file. Why another file can't load as one ('' = it can): a Full Backup,
// an engine or Adventure save would load as a blank sheet and be saved over the character.
function charFileError(d) {
  if (isBackupFile(d)) return 'this is a Full Backup. Use Restore Full Backup to load it.';
  if (isPartyFile(d)) return 'this file holds a whole party. Use Import Whole Party to load it.';
  return d && typeof d === 'object' && !Array.isArray(d) && (typeof d.name === 'string' || (!!d.stats && typeof d.stats === 'object')) ? '' : "this isn't a character save (Export Save makes one).";
}
// The map pictures' store (the same database js/map.js opens). fn gets the store; resolves with its request's result.
async function exportBackup() {
  const b = await makeBackup();
  downloadFile(`SoloPlay_Backup_${b.savedAt.slice(0, 10)}.json`, JSON.stringify(b));
  try { localStorage.setItem(LAST_BACKUP_KEY, b.savedAt); } catch (e) {}
  hideNotice('backupOffer'); renderBackupAge();
  return b;
}
function importBackup(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = async ev => {
    try { await restoreBackupData(JSON.parse(ev.target.result), file.name); }
    catch (err) { alert('Restore failed: ' + err.message); }
    e.target.value = '';
  };
  r.readAsText(file);
}
// "Backup: 3 days ago" in the header and the Save Files panel.
function backupAgeText() {
  const t = Date.parse(localStorage.getItem(LAST_BACKUP_KEY) || '');
  if (!t) return 'never';
  const days = Math.floor((Date.now() - t) / 864e5);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago (${new Date(t).toLocaleDateString()})`;
}
function renderBackupAge() {
  const txt = backupAgeText();
  const h = $('backupAge'); if (h) { h.textContent = `Download backup (last: ${txt.replace(/ \(.*\)$/, '')})`; h.title = `Last full backup: ${txt}. Click to download a new one.`; }
  const p = $('backupInfo'); if (p) p.textContent = `Last full backup: ${txt}.`;
}
// A small bar at the top of the page (a backup offer, the two-tab warning).
function showNotice(id, html) {
  let n = $(id);
  if (!n) { n = document.createElement('div'); n.id = id; n.className = 'app-notice'; n.setAttribute('role', 'status'); document.body.prepend(n); }   // read out when it appears
  n.innerHTML = `${html}<button class="mini-btn ghost" onclick="hideNotice('${id}')" title="Close" aria-label="Close">✕</button>`;
}
function hideNotice(id) { const n = $(id); if (n) n.remove(); }
// The end of a fight is a good moment for a backup.
if (typeof window.endCombat === 'function') {
  const endCombat0 = window.endCombat;
  window.endCombat = function (...a) {
    const r = endCombat0.apply(this, a);
    // NP-12: never backed up (a first fight on a fresh browser) says why it matters
    try { const never = backupAgeText() === 'never'; showNotice('backupOffer', never ? `🏁 The fight is over. Your game saves in this browser only: clearing browser data erases it. <button class="mini-btn" onclick="exportBackup()">⬇️ Download a backup</button>` : `🏁 The fight is over. Last full backup: ${esc(backupAgeText())}. <button class="mini-btn" onclick="exportBackup()">⬇️ Download Backup</button>`); } catch (e) { console.error(e); }
    return r;
  };
}
// Two tabs of Play would overwrite each other's saves: each tab says hello on start and the others answer.
(function () {
  const me = Math.random().toString(36).slice(2), others = new Set();
  const say = k => { try { localStorage.setItem(k, JSON.stringify({ id: me, t: Date.now() })); } catch (e) {} };
  const warn = () => showNotice('twoTabsWarning', '⚠️ SoloPlay is open in another tab too. Close one of them: each tab saves over the other\'s changes.');
  window.addEventListener('storage', ev => {
    if (!['soloDndPlayHello', 'soloDndPlayHere', 'soloDndPlayBye'].includes(ev.key) || !ev.newValue) return;
    let o = null; try { o = JSON.parse(ev.newValue); } catch (e) { return; }
    if (!o || o.id === me) return;
    if (ev.key === 'soloDndPlayBye') { others.delete(o.id); if (!others.size) hideNotice('twoTabsWarning'); return; }
    others.add(o.id); warn(); if (ev.key === 'soloDndPlayHello') say('soloDndPlayHere');
  });
  window.addEventListener('pagehide', () => say('soloDndPlayBye'));
  document.addEventListener('DOMContentLoaded', () => { say('soloDndPlayHello'); renderBackupAge(); });
})();
