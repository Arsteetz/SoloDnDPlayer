// =====================================================================
// CAMPAIGN SYNC (sheet side of engine/bridge.js)
// ---------------------------------------------------------------------
// - Campaign -> sheet: on start-up and whenever engine.html publishes
//   'soloDndCampaignParty', SoloBridge.syncSheetParty(P) copies HP, slots,
//   uses, conditions, gold and loot into the party; the active sheet is
//   re-shown and saved. Never during a fight (it waits until the fight ends),
//   and after a Battle view fight the sheet keeps what was spent in it
//   (slots, feature uses, Hit Dice): engine.html pulls those from the sheet.
// - ↶ Undo of a step the campaign already took (P.undoHold, js/undo.js): the sheet keeps the numbers it went back to, and
//   engine.html takes them from it; loot, levels and time still come from the campaign.
// - Campaign items used up or removed on a sheet: P.usedItems = [{uid, name, at}]
//   so engine.html drops them from the party's items. Once dropped they move to P.usedDone (the last 30): ↶ Undo of the step that
//   used one up puts it back on the sheet and the campaign gives it to the party again (js/undo.js, engine/bridge.js pullSheet).
// - Campaign time: when the published game time moves on, the sheet's own
//   timed spell effects and Concentration count down (Spells.passTime).
// - Sheet rests -> campaign: P.lastRest = { kind, ids, at } so engine.html
//   turns a sheet rest into a campaign rest and the clock moves.
// - Long rest and level-up clear a leftover Unconscious and Prone.
// - Milestones the player logs on the 📚 Adventure page (⭐ Milestone reached) become ⭐ story lines in the adventure log, once
//   each (logMilestones, P.milestonesLogged).
// - Campaign level-ups: a milestone in the campaign raises the level and Max HP on every sheet
//   (SoloBridge.campaignToSheet). Each sheet then runs its own level-up (handleLevelChange: new features,
//   spell slots, subclass and ability score choices) the next time it is on screen: at once for the
//   sheet you are looking at, and when you switch to them for the others.
// - Sheet level-ups and ⚡ Sync Features -> campaign: P.leveled = { memberId: time } so engine.html takes
//   the character's new features.
// - A party slot given to another character (a new one, or a swap in 👥 Characters) takes nothing the
//   campaign still holds for the one who left; engine.html then puts the newcomer in that slot.
// - A whole party loaded from a file (⬆️ Import Whole Party) while a campaign is linked: the campaign's loot stays
//   with the party (js/party.js importPartyData), nothing is reported as used, and the loaded party is synced at once.
//   A party file whose counters are from another run of the campaign (both saves restored into a fresh browser)
//   links again from the campaign's state (engine/bridge.js, 6.).
// - A party file loaded while a campaign runs that was never linked to it (or was linked to another module) takes the
//   campaign purse: the sheets' coins are matched to it once, and the log says so (engine/bridge.js, 7.). A rest any
//   party noted before it first linked is not sent to the campaign.
// - engine.html New scene (or a game without a campaign) takes the published state away: the sheet stops treating the
//   old campaign's items as campaign loot (engine/bridge.js, 8.).
// - Campaign loot is the party's, not one character's: when its carrier leaves the table (a swap or a new
//   character in the slot, To saved, Remove) the items stay (js/party.js keepLoot/giveLoot ask lootOf here):
//   the newcomer in that slot carries them, or the first member who stays. They are never reported as used.
// =====================================================================
(function () {
  const B = () => window.SoloBridge;
  const OUT = 'soloDndCampaignParty';
  const inFight = () => (S.combat && S.combat.active) || !!(P.shared && P.shared.combat && P.shared.combat.active);
  let pending = false, holdTimer = null;
  const UNDO_KEEP = ['hp', 'tempHp', 'hitDiceUsed', 'spellSlots', 'trackers', 'conditions', 'deathSaves', 'exhaustion'];   // what campaignToSheet would overwrite
  const HOLD_MS = 5000;   // how long a finished fight waits for the campaign's result once its report was taken
  const pub = () => { try { return JSON.parse(localStorage.getItem(OUT) || 'null'); } catch (e) { return null; } };

  function sync(why) {
    const br = B(); if (!br || !br.syncSheetParty || typeof P === 'undefined' || !Array.isArray(P.members)) return false;
    const p = pub(); if (!p) return false;
    if (inFight()) { pending = true; return false; }
    logMilestones(p);   // story lines only: they need no hold or level-up to settle first
    // a level-up is asking its questions: the sheet is half-way through it, so the campaign waits
    if (levelBusyNow()) { pending = true; clearTimeout(busyTimer); busyTimer = setTimeout(() => sync(why), 1000); return false; }
    // A Battle view fight just ended: until the campaign has taken its report, what it published is from
    // before the fight, so nothing is copied yet (the storage events below try again).
    let hold = !!P.fightHold;
    if (hold && br.pending && br.pending().length) { pending = true; return false; }
    pending = false;
    // The campaign empties the report queue first and publishes the fight's result a moment later. A sync that
    // lands in between finds nothing new: the hold has to stay until that result arrives, or the campaign's
    // numbers from before the fight would then be copied over what was spent in it. It waits HOLD_MS from the
    // moment the report was seen taken (the campaign publishes nothing when the fight changed nothing for it).
    if (hold && !P.fightHold.taken) P.fightHold.taken = Date.now();
    if (hold && (P.campaignRev || 0) >= p.rev && P.campaignModule === p.module && Date.now() - P.fightHold.taken > HOLD_MS) { delete P.fightHold; hold = false; saveData(); }
    { const m = activeMember(); if (m && typeof gatherCharData === 'function') { try { m.data = memberOnly(gatherCharData({ log: false })); } catch (e) {} } }   // the sheet on screen into P first
    // ↶ Undo put back a party from before a step the campaign had already taken (js/undo.js keepUndone): its numbers win, as after a
    // fight; loot, levels and time still come from the campaign. engine.html then takes the sheet's numbers (pullSheet).
    const undone = P.undoHold ? P.members.map(m => ({ m, d: m.data ? UNDO_KEEP.reduce((o, k) => { if (k in m.data) o[k] = m.data[k]; return o; }, {}) : null })) : null;
    delete P.undoHold;
    const lastTime = P.campaignTime;
    // After a fight the sheet is the one that knows what was spent (spell slots, feature uses, Hit Dice):
    // those stay, the campaign's HP, conditions and loot are taken, and engine.html then pulls the sheet's numbers.
    const keep = hold ? P.members.map(m => ({ m, d: m.data ? { spellSlots: m.data.spellSlots, trackers: m.data.trackers, hitDiceUsed: m.data.hitDiceUsed } : null })) : null;
    const changed = br.syncSheetParty(P);
    const coins = changed && br.lastSync && br.lastSync.coins;
    const levelOnly = changed && br.lastSync && br.lastSync.levelOnly;   // only a level brought back (engine/bridge.js): a fight's hold stays
    if (undone && changed) undone.forEach(k => { if (k.d && k.m.data) Object.assign(k.m.data, k.d); });
    if (hold && changed && !levelOnly) {
      keep.forEach(k => { if (k.d && k.m.data) Object.assign(k.m.data, k.d); });
      delete P.fightHold;
    }
    // nothing new yet: look again once the wait is over, so the hold never outlives it
    else if (hold) { clearTimeout(holdTimer); holdTimer = setTimeout(() => sync('after the fight'), HOLD_MS + 50); }
    settleItems(p);
    // campaign time: count down the sheet's own timed effects
    const t = parseInt(p.time) || 0;
    let minutes = 0;
    if (P.campaignModule === p.module) {
      if (typeof lastTime === 'number' && t > lastTime) minutes = Math.floor((t - lastTime) / 60);
      // a rest taken on the sheet already passed its hours there: the campaign's clock moving for it doesn't count them again
      if (minutes && P.restAhead) { const n = Math.min(minutes, P.restAhead); minutes -= n; delete P.restAhead; }
      if (typeof lastTime !== 'number' || t !== lastTime) P.campaignTime = t;
    }
    if (!changed && !minutes) { if (hold || undone) saveData(); levelUpSoon(); return false; }
    const m = activeMember();
    if (changed && m) applyCharData(m.data, { keepShared: true });
    if (minutes && window.Spells && Spells.passTime) Spells.passTime(minutes, `${minutes >= 60 ? Math.round(minutes / 6) / 10 + ' h' : minutes + ' min'} passed in the campaign`);
    // one line, not a run of them: several campaign updates in a row (a rest, loot, a level) each sync the sheet
    if (changed && !levelOnly) { const last = $('log') && $('log').lastElementChild; if (!(last && /Synced with the campaign/.test(last.textContent || ''))) logMsg(`🔗 Synced with the campaign${why ? ` (${why})` : ''}: HP, spell slots, feature uses, conditions and loot.`); }
    // a first link brought the party's coins to the campaign purse (engine/bridge.js 7.): say so, the change is the player's to see
    if (coins) logMsg(`💰 The party's coins now match the campaign purse: ${coins.to} gp (the sheets had ${coins.from} gp). Change the purse in the campaign (± on the Adventure tab) if that is not right.`);
    if (typeof renderRoster === 'function') renderRoster();
    if (typeof renderPlay === 'function') renderPlay();
    if (typeof saveNow === 'function') saveNow(); else saveData();
    levelUpSoon();
    return true;
  }

  // ---------- campaign level-ups: the sheet's own level-up ----------
  // The campaign raised this character's level (and Max HP) but the sheet's level-up has not run yet:
  // the level on the sheet is above the level its features were applied for.
  let busyTimer = null, lvlTimer = null;
  const levelBusyNow = () => { try { return typeof levelBusy !== 'undefined' && !!levelBusy; } catch (e) { return false; } };
  const modalOpen = () => { const ov = $('modalOverlay'); return !!(ov && ov.style.display === 'flex'); };
  const builderOpen = () => { const el = $('builder'); return !!(el && el.style.display && el.style.display !== 'none' && el.innerHTML); };   // the character creator (js/builder.js)
  function levelUpDue() {
    if (typeof P === 'undefined' || !P.campaignModule || typeof CLASSES === 'undefined' || !$('charClass') || !CLASSES[$('charClass').value]) return false;
    const done = parseInt(S.appliedLevel) || 0;
    return done > 0 && done < charLevel();
  }
  // Runs the sheet's level-up for the character on screen when one is due; waits (and looks again) while a
  // fight, an open window or another level-up is in the way.
  function levelUpSoon() {
    clearTimeout(lvlTimer); lvlTimer = null;
    if (!levelUpDue()) return false;
    if (inFight() || modalOpen() || builderOpen() || levelBusyNow()) { lvlTimer = setTimeout(levelUpSoon, 1000); return false; }
    if (!(typeof levelLogged === 'function' && levelLogged(`${parseInt(S.appliedLevel) || 0}>${charLevel()}`))) logMsg(`⭐ **${$('charName').value || 'Your character'} reached level ${charLevel()} in the campaign.** Level and Max HP are already on the sheet; now the level-up choices and new features.`);
    Promise.resolve(window.handleLevelChange()).catch(e => console.error(e));
    return true;
  }
  // The player's milestones from the 📚 Adventure page (⭐ Milestone reached, engine/bridge.js 9.): each one goes into the
  // adventure log once, as a story line of the journal's current day. P.milestonesLogged remembers which (saved with the party).
  function logMilestones(p) {
    const list = (p && p.milestones) || []; if (!list.length || typeof logMsg !== 'function') return false;
    const seen = P.milestonesLogged = Array.isArray(P.milestonesLogged) ? P.milestonesLogged : [];
    const key = m => `${p.module}:${m.id}:${m.text}`;
    const fresh = list.filter(m => !seen.includes(key(m)));
    if (!fresh.length) return false;
    fresh.forEach(m => {
      seen.push(key(m));
      logMsg(`⭐ **Milestone:** ${m.text}${m.levelUp ? ` (the party reaches level ${m.level})` : ''}`);
      const el = $('log') && $('log').lastElementChild; if (el && window.Journal && Journal.tag) Journal.tag(el, 'story');
    });
    if (seen.length > 200) seen.splice(0, seen.length - 200);
    saveData();
    return true;
  }

  // The campaign items in an inventory list: the ones the linked campaign still holds (by their campaign uid).
  // These belong to the party, so they stay at the table when the character who carries them leaves (js/party.js).
  function lootOf(inv) {
    if (typeof P === 'undefined' || !P.campaignModule || !Array.isArray(inv)) return [];
    const p = pub(); if (!p || p.module !== P.campaignModule) return [];
    const still = new Set((p.items || []).map(i => i.uid));
    return inv.filter(i => i && i.campaign && still.has(i.campaign));
  }
  window.CampaignSync = { sync, pending: () => pending, levelUpDue: () => levelUpDue(), levelUpSoon: () => levelUpSoon(), lootOf };

  window.addEventListener('storage', ev => { if (ev.key === OUT) sync('campaign update'); else if (ev.key === 'soloDndSheetFights' && pending) sync('after the fight'); });
  wrap('endCombat', (o, a) => {
    const fought = !!(S.combat && S.combat.active);
    const r = o(...a);
    if (fought && pub() && B() && B().pending && B().pending().length) P.fightHold = { at: Date.now() };   // a report is waiting for the campaign
    if (fought || pending) { saveData(); setTimeout(() => sync('after the fight'), 0); }
    return r;
  });

  // ---------- campaign items used up or dropped on the sheet -> campaign ----------
  // Every campaign item on a sheet carries its campaign uid. When one disappears from the sheets
  // (a potion drunk, an item removed), P.usedItems tells engine.html to drop it from the party's items.
  const uidsNow = () => { const out = {}; (P.members || []).forEach(m => { const inv = m.id === P.activeId && Array.isArray(S.inventory) ? S.inventory : (m.data && m.data.inventory) || []; inv.forEach(i => { if (i && i.campaign) out[i.campaign] = i.name || ''; }); }); return out; };
  let lastUids = null;
  function watchItems() {
    if (typeof P === 'undefined' || !Array.isArray(P.members) || !P.campaignModule) return;
    const now = uidsNow();
    if (lastUids) {
      const p = pub(); const still = new Set(((p && p.items) || []).map(i => i.uid));
      Object.keys(lastUids).forEach(uid => {
        if (uid in now || !still.has(uid)) return;   // still carried, or the campaign already took it away
        P.usedItems = (P.usedItems || []).filter(x => x.uid !== uid).concat([{ uid, name: lastUids[uid], at: Date.now() }]).slice(-30);
      });
    }
    // an item that is on a sheet (again) was not used up: e.g. it changed hands while a character was swapped
    unreport(now);
    lastUids = now;
  }
  function unreport(now) {
    if (Array.isArray(P.usedItems) && P.usedItems.some(x => x.uid in now)) { P.usedItems = P.usedItems.filter(x => !(x.uid in now)); if (!P.usedItems.length) delete P.usedItems; }
  }
  // forget the ones the campaign has dropped; P.usedDone keeps the last 30 of them, so ↶ Undo of the step that used one up can give
  // it back (js/undo.js keepUndone)
  function settleItems(p) {
    if (Array.isArray(P.usedItems) && P.usedItems.length) {
      const still = new Set(((p && p.items) || []).map(i => i.uid)), done = P.usedItems.filter(x => !still.has(x.uid));
      if (done.length) P.usedDone = (Array.isArray(P.usedDone) ? P.usedDone : []).filter(x => !done.some(y => y.uid === x.uid)).concat(done).slice(-30);
      P.usedItems = P.usedItems.filter(x => still.has(x.uid)); if (!P.usedItems.length) delete P.usedItems;
    }
    lastUids = uidsNow();
  }
  wrap('saveData', (o, a) => { try { watchItems(); } catch (e) { console.warn(e); } return o(...a); });
  // What is written for the campaign to read never names an item that is on a sheet at that moment: while a whole
  // party is loaded (js/party.js importPartyData) the loot is off the sheets for an instant, a save in between
  // notes it as used, and it is handed to the loaded party before the party is stored.
  wrap('saveParty', (o, a) => { try { if (typeof P !== 'undefined' && Array.isArray(P.usedItems) && Array.isArray(P.members)) unreport(uidsNow()); } catch (e) { console.warn(e); } return o(...a); });

  // ---------- sheet rests -> campaign ----------
  // A party rest (each sheet rests in turn) is one rest for the campaign, told once when the last sheet has rested.
  let group = null;
  // restAhead: the minutes the sheet counted for the rest it tells the campaign (one rest, so a party rest counts once)
  // shortcut: a rest the campaign then refuses leaves restAhead to the next move of its clock; it can't refuse a sheet rest (force) outside a fight
  const ahead = kind => { if (P.campaignModule) P.restAhead = kind === 'long' ? 480 : 60; };
  function noteRest(kind) {
    if (group) { group.kind = kind; group.ids.add(P.activeId); return; }
    P.lastRest = { kind, ids: [P.activeId], at: Date.now() }; ahead(kind);
  }
  const groupStart = () => { group = { kind: null, ids: new Set() }; };
  const groupEnd = () => { const g = group; group = null; if (g && g.kind && g.ids.size) { P.lastRest = { kind: g.kind, ids: [...g.ids], at: Date.now() }; ahead(g.kind); saveData(); } };
  wrap('takeLongRest', (o, a) => { noteRest('long'); const r = o(...a); clearDown(); saveData(); return r; });
  wrap('takeShortRest', (o, a) => Promise.resolve(o(...a)).then(r => { noteRest('short'); saveData(); return r; }));
  wrap('partyLongRest', (o, a) => { groupStart(); try { return o(...a); } finally { groupEnd(); } });
  wrap('partyShortRest', (o, a) => { groupStart(); return Promise.resolve(o(...a)).then(r => { groupEnd(); return r; }, e => { groupEnd(); throw e; }); });

  // ---------- long rest and level-up: no leftover Unconscious or Prone ----------
  function clearDown() {
    if ((parseInt($('charHP').value) || 0) <= 0 || Spells.sleepsOn()) return;
    const c = S.conditions || {}; const gone = [];
    ['unconscious', 'prone'].forEach(k => { if (c[k]) { delete c[k]; gone.push(k[0].toUpperCase() + k.slice(1)); } });
    if (gone.length) { logMsg(`🌅 No longer ${gone.join(' or ')}.`); if (typeof renderConditions === 'function') renderConditions(); }
  }
  wrap('handleLevelChange', (o, a) => { const r = o(...a); Promise.resolve(r).then(() => { clearDown(); saveData(); }); return r; });
  // a level-up or ⚡ Sync Features finished: tell the campaign once, so it takes the new features (engine/bridge.js pullSheet)
  wrap('syncFeatures', (o, a) => { const id = P.activeId; const r = o(...a); Promise.resolve(r).then(() => { if (!P.campaignModule || id !== P.activeId) return; P.leveled = Object.assign({}, P.leveled, { [id]: Date.now() }); saveData(); }, () => {}); return r; });
  // another member comes on screen: their campaign level-up may still be waiting
  // a moment later: code that shows another sheet only for a moment (time passing, a poison's save) has switched back by then
  wrap('switchMember', (o, a) => { const r = o(...a); clearTimeout(lvlTimer); lvlTimer = setTimeout(levelUpSoon, 0); return r; });

  // after main.js has loaded the party (DOMContentLoaded)
  const onLoad = () => setTimeout(() => sync('load'), 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onLoad); else onLoad();
})();
