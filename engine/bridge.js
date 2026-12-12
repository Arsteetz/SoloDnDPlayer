// =====================================================================
// SHEET <-> CAMPAIGN BRIDGE
// Loaded by index.html (the character sheet) and engine.html (the campaign).
// Both pages share the browser's localStorage, so the bridge keeps the two in
// step without copying anything by hand:
//
// 1. Sheet fights -> campaign. js/battle.js calls SoloBridge.sheetCombatEnded(report)
//    when a Battle-view fight ends; the report waits under 'soloDndSheetFights' until
//    engine.html applies it (sheetCombatResult action).
// 2. Campaign -> sheet. After every campaign action engine.html calls
//    SoloBridge.publish(game): the party's HP, temp HP, Hit Dice, spell slots, feature
//    uses, conditions, death saves and exhaustion, plus a loot ledger (gold and items
//    the party gained or lost), go to 'soloDndCampaignParty' with a rising rev.
//    The sheet applies that with SoloBridge.syncSheetParty(P) (see below) on load and
//    on the storage event, and then saves.
// 3. Sheet -> campaign. When the sheet saves 'soloDndParty', engine.html calls
//    SoloBridge.pullSheet(game): a member whose sheet is caught up (P.campaignRev is the
//    last published rev) and differs from the campaign is synced into it (the sheet's
//    numbers win: it was the last edit). A rest taken on the sheet (P.lastRest =
//    { kind: 'short'|'long', ids: [...], at }) becomes a campaign rest, so the clock moves.
//    Campaign items the sheet used up or removed (P.usedItems = [{uid, name, at}]) are dropped from the
//    party's items. Nothing is pulled while either side is in combat (the fight report covers that).
// 4. Levels. A campaign (milestone) level-up is published with each member's level and Max HP. The sheet
//    takes both (campaignToSheet) and then runs its own level-up for the choices and new features
//    (js/campaignsync.js). When a sheet has finished a level-up or ⚡ Sync Features it says so in
//    P.leveled = { memberId: time }, and pullSheet syncs that member so the campaign has the new features.
// 5. Who is in a slot. Each published member carries its character id (charId), class and species. When a
//    party slot is given to another character (a new one from the creator, or a swap in 👥 Characters), the
//    sheet takes nothing the campaign holds for the one who left (SRDEngine.sheetReplaced), and pullSheet
//    puts the newcomer into the campaign's slot as their sheet says. An empty sheet (no name) replaces no one.
// 6. Which run the numbers belong to. rev and seq only mean something inside one run of publishing, so every
//    published state carries the run's id (epoch, made when 'soloDndCampaignParty' is first written for a module,
//    and since: when). A party that remembers another run (P.campaignEpoch), or a rev above the published one,
//    was loaded from a file into a browser where the campaign started publishing afresh (both saves restored
//    into a new browser). The sheet then links again instead of waiting for rev to pass its old number: it takes
//    the campaign's state, and the loot is matched item by item (reconcileItems) instead of by the ledger.
// 7. A party that links for the first time (it was never linked, or it was linked to another module): its loot is
//    matched item by item (reconcileItems), and a rest it noted before the link is not told to the campaign. At a
//    campaign's start the purse was just made from the sheets' coins, so the coins stay. A party file loaded while a
//    campaign runs that was never linked to it (another party, or the same one saved before the campaign; js/party.js
//    sets P.takePurse) has its coins brought to the campaign purse (matchPurse), since the purse is the party's coins
//    together; the sheet's log says what changed. Sheets that are all empty (no name) do not link at all.
// 8. No campaign any more. engine.html New scene, or ⬆️ Import / ↶ Undo to a game without a campaign, removes the
//    published state and any fight report waiting for it (unpublish), so the sheet no longer treats the old
//    campaign's items as campaign loot. A later campaign links the sheet again (7., or 6. for the same module).
// 9. Milestones. The campaign's milestone log (the ⭐ Milestone reached button) is published as milestones [{id, text, day,
//    level, levelUp}]; the sheet logs each one it has not logged yet (P.milestonesLogged) as a ⭐ line (js/campaignsync.js).
// =====================================================================
(function (root) {
  const FIGHTS = 'soloDndSheetFights', OUT = 'soloDndCampaignParty', PARTY = 'soloDndParty', GAME = 'soloDndEngineGame';
  const ls = () => root.localStorage;
  const read = (k, d) => { try { const v = ls().getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const write = (k, v) => { try { ls().setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn(e); return false; } };
  // The campaign's id for the sheets: a save turned into Free play (engine/module.js toFreePlay) keeps its old module's,
  // so the party stays linked to it (a new link would match its loot again and could count campaign items twice).
  const linkId = c => c.convertedFrom || c.module;
  function hasCampaign() { const st = read(GAME, null); return !!(st && st.campaign && st.campaign.module); }
  const num = v => { const n = parseInt(v); return isNaN(n) ? 0 : n; };

  // ---------- 1. sheet fights ----------
  function sheetCombatEnded(report) {
    if (!report || !hasCampaign()) return false;
    const q = read(FIGHTS, []); q.push({ at: Date.now(), report });
    return write(FIGHTS, q.slice(-20));
  }
  function drain(game) {
    const q = read(FIGHTS, []); if (!q.length || !game) return 0;
    write(FIGHTS, []);
    let n = 0; q.forEach(x => { const r = game.dispatch({ type: 'sheetCombatResult', report: x.report }); if (r.ok) n++; else console.warn('sheet fight not applied:', r.error); });
    return n;
  }

  // ---------- 2. campaign -> sheet ----------
  function memberOf(c) {
    const p = root.SRDEngine.characterPatch(c);
    const uses = {}; Object.entries(c.resources || {}).forEach(([k, r]) => { uses[k] = r.used || 0; });
    const slots = {}; Object.entries(p.spellSlots || {}).forEach(([l, s]) => { slots[l] = s.used || 0; });
    const conditions = {}; Object.entries(p.conditions || {}).forEach(([k, v]) => { conditions[k] = v === true ? { source: 'campaign' } : { source: (v && v.source) || 'campaign' }; });
    return { name: c.name, charId: c.charId || null, className: c.className || null, species: c.species || null, level: c.level || 1, maxHp: p.maxHp, hp: p.hp, tempHp: p.tempHp, hitDiceUsed: p.hitDiceUsed, slots, uses, conditions, deathSaves: p.deathSaves, exhaustion: p.exhaustion, stable: p.stable, dead: p.dead };
  }
  function snapshot(game) {
    const st = game.view(); const c = st.campaign; if (!c) return null;
    const members = {}; game.party().forEach(p => { members[p.id] = memberOf(p); });
    const w = c.world || { gold: 0, items: [] };
    // time: game seconds, so the sheet can end its own timed effects (Spiritual Weapon) when time passes
    const out = { module: linkId(c), time: st.time || 0, members, gold: w.gold || 0, items: (w.items || []).map(i => ({ uid: i.uid, name: i.name, holder: i.holder || null })) };
    // the player's milestones (⭐ Milestone reached): the sheet writes each new one into its adventure log once (js/campaignsync.js)
    if ((c.milestoneLog || []).length) out.milestones = c.milestoneLog.slice(-50).map(m => ({ id: m.id, text: m.text, day: m.day, level: m.level, levelUp: !!m.levelUp }));
    return out;
  }
  // Writes the campaign's party state when it changed. Returns the published object (or null).
  function publish(game) {
    const snap = snapshot(game); if (!snap) return null;
    const prev = read(OUT, null);
    const same = prev && prev.module === snap.module && prev.time === snap.time && JSON.stringify(prev.members) === JSON.stringify(snap.members) && prev.gold === snap.gold && JSON.stringify(prev.items) === JSON.stringify(snap.items) && JSON.stringify(prev.milestones || []) === JSON.stringify(snap.milestones || []);
    if (same) return prev;
    // loot ledger: what changed in the purse and the item list since the last publish
    const ledger = (prev && prev.module === snap.module ? prev.ledger : []) || [];
    let seq = (prev && prev.seq) || 0;
    if (prev && prev.module === snap.module) {
      const dg = Math.round((snap.gold - (prev.gold || 0)) * 100) / 100;
      if (dg) ledger.push({ seq: ++seq, gold: dg });
      const had = new Set((prev.items || []).map(i => i.uid)), has = new Set(snap.items.map(i => i.uid));
      snap.items.filter(i => !had.has(i.uid)).forEach(i => ledger.push({ seq: ++seq, add: i }));
      (prev.items || []).filter(i => !has.has(i.uid)).forEach(i => ledger.push({ seq: ++seq, remove: i }));
    } else snap.items.forEach(i => ledger.push({ seq: ++seq, add: i }));
    // the run these numbers belong to: kept while this module keeps publishing here, new when it starts afresh
    const kept = prev && prev.module === snap.module && prev.epoch ? { epoch: prev.epoch, since: prev.since || 0 } : null;
    const now = Date.now();
    const run = kept || { epoch: now.toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36), since: now };
    const out = Object.assign(snap, { rev: ((prev && prev.rev) || 0) + 1, at: now, seq, ledger: ledger.slice(-100) }, run);
    write(OUT, out);
    return out;
  }
  // The game on screen has no campaign (New scene, an Import or Undo without one): what was published for the old
  // campaign, and fight reports waiting for it, go, so the sheet does not stay linked to a campaign that is gone.
  function unpublish() {
    let gone = false;
    try { if (ls().getItem(OUT) !== null) { ls().removeItem(OUT); gone = true; } if (ls().getItem(FIGHTS) !== null) ls().removeItem(FIGHTS); } catch (e) { console.warn(e); }
    return gone;
  }
  // One member's sheet data with the campaign's numbers (a new object; the sheet keeps maxHp,
  // spell slot and use maximums, and everything else).
  // A campaign level-up (the campaign's level is above the sheet's) also brings the level and the campaign's
  // Max HP. appliedLevel stays at the old level: that tells the sheet its own level-up (features, subclass,
  // ability score choices, spell slots) is still to run from there (js/campaignsync.js runs it).
  function campaignToSheet(d, m) {
    if (!d || !m) return d;
    const out = Object.assign({}, d);
    const lv = Math.max(1, num(d.level));
    if (num(m.level) > lv) {
      out.level = String(Math.min(20, num(m.level)));
      out.appliedLevel = Math.min(lv, parseInt(d.appliedLevel) || lv);
      if (num(m.maxHp) > 0) out.maxHp = String(num(m.maxHp));
    }
    const max = num(out.maxHp) || m.hp;
    out.hp = String(Math.max(0, Math.min(max, m.hp)));
    out.tempHp = String(m.tempHp || 0);
    out.hitDiceUsed = m.hitDiceUsed || 0;
    if (d.spellSlots) { out.spellSlots = {}; Object.entries(d.spellSlots).forEach(([l, s]) => { out.spellSlots[l] = Object.assign({}, s, l in m.slots ? { used: Math.min(num(s.max), m.slots[l]) } : {}); }); }
    const key = t => root.SRDEngine.trackerKey((t && t.name) || '');
    if (Array.isArray(d.trackers)) out.trackers = d.trackers.map(t => t && key(t) in m.uses && num(t.max) ? Object.assign({}, t, { used: Math.min(num(t.max), m.uses[key(t)]) }) : t);
    out.conditions = Object.assign({}, m.conditions);
    // the campaign knows only that a condition is on: how long it lasts and how it ends (a sleep poison) stays the sheet's
    Object.entries(d.conditions || {}).forEach(([k, c]) => { if (out.conditions[k] && c && (c.mins || c.mon)) out.conditions[k] = c; });
    out.deathSaves = Object.assign({ successes: 0, failures: 0 }, m.deathSaves);
    out.exhaustion = m.exhaustion || 0;
    return out;
  }
  // Loot ledger entries after `fromSeq` applied to the sheet party: gold to the first member,
  // items to their holder (or the first member). Returns the new seq.
  function applyLedger(members, pub, fromSeq) {
    if (!pub || !members || !members.length) return fromSeq || 0;
    const first = members[0];
    (pub.ledger || []).filter(e => e.seq > (fromSeq || 0)).forEach(e => {
      if (e.gold) {
        // Gold found goes to the first member. Gold spent comes out of the first member's gp, then the others' in turn
        // (the campaign purse is everyone's coins together), so the sheets and the purse stay in step.
        let cents = Math.round(e.gold * 100);
        const gpOf = m => { const d = m.data = m.data || {}; d.currency = Object.assign({ cp: '0', sp: '0', ep: '0', gp: '0', pp: '0' }, d.currency); return d.currency; };
        if (cents >= 0) { const cur = gpOf(first); cur.gp = String(Math.round((parseFloat(cur.gp) || 0) * 100 + cents) / 100); }
        else members.forEach(m => { if (cents >= 0) return; const cur = gpOf(m); const have = Math.round((parseFloat(cur.gp) || 0) * 100); const take = Math.min(have, -cents); if (take > 0) { cur.gp = String((have - take) / 100); cents += take; } });
      }
      // an item the campaign gives back after ↶ Undo (pullSheet, campaignGive) links the sheet's row that waits for it
      if (e.add) { const row = members.map(x => ((x.data && Array.isArray(x.data.inventory) && x.data.inventory) || []).find(i => i && i.campaignGive && !i.campaign && i.name === e.add.name)).find(Boolean); if (row) { row.campaign = e.add.uid; delete row.campaignGive; } }
      // an item a sheet already carries (it stayed with the party when another party file was loaded) is not added twice
      if (e.add && !members.some(x => x.data && Array.isArray(x.data.inventory) && x.data.inventory.some(i => i && i.campaign === e.add.uid))) { const m = members.find(x => x.id === e.add.holder) || first; const d = m.data = m.data || {}; d.inventory = (d.inventory || []).concat([{ id: Date.now() * 100 + (e.seq % 100), name: e.add.name, qty: 1, campaign: e.add.uid }]); }
      if (e.remove) members.forEach(m => { if (m.data && Array.isArray(m.data.inventory)) m.data.inventory = m.data.inventory.filter(i => i.campaign !== e.remove.uid); });
    });
    return pub.seq || fromSeq || 0;
  }
  // The sheets' campaign items matched to what the campaign holds, item by item (no ledger): used when the party
  // and the campaign come from different runs of publishing. Nothing is taken off a sheet.
  //  - a row tagged with a uid the campaign uses for another item (or not at all) loses the tag and stays as the
  //    character's own item, so it can never stand in for (or use up) a different campaign item;
  //  - an item the campaign holds that no sheet carries goes to its holder (or the first member), unless the
  //    party has it down as used up (P.usedItems): then the campaign drops it as usual.
  function reconcileItems(P, pub) {
    const members = (P && P.members) || []; if (!pub || !members.length) return false;
    const names = {}; (pub.items || []).forEach(i => { names[i.uid] = i.name; });
    const have = new Set(); let changed = false;
    members.forEach(m => { const inv = m.data && m.data.inventory; if (!Array.isArray(inv)) return;
      inv.forEach((i, k) => { if (!i || !i.campaign) return;
        if (names[i.campaign] === i.name && !have.has(i.campaign)) { have.add(i.campaign); return; }
        const c = Object.assign({}, i); delete c.campaign; inv[k] = c; changed = true; }); });
    const used = new Set((Array.isArray(P.usedItems) ? P.usedItems : []).filter(x => x && names[x.uid] === x.name).map(x => x.uid));
    let n = 0;
    (pub.items || []).forEach(i => { if (have.has(i.uid) || used.has(i.uid)) return;
      const m = members.find(x => x.id === i.holder) || members[0]; const d = m.data = m.data || {};
      d.inventory = (d.inventory || []).concat([{ id: Date.now() * 100 + (n++ % 100), name: i.name, qty: 1, campaign: i.uid }]); have.add(i.uid); changed = true; });
    return changed;
  }
  // The sheets' coins (all of them, in gp) brought to the campaign purse: more goes to the first member's gp; less comes
  // out of each member's gp in turn, then, if that is not enough, their other coins are changed into gp and taken.
  // Returns { from, to } in gp when it changed something, else null.
  const TO_CP = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
  function coinsOf(d) { return Object.entries((d && d.currency) || {}).reduce((t, [k, v]) => t + Math.round((parseFloat(v) || 0) * (TO_CP[k] || 0)), 0); }
  function matchPurse(members, gold) {
    if (!members || !members.length || typeof gold !== 'number' || isNaN(gold)) return null;
    const have = members.reduce((t, m) => t + coinsOf(m.data), 0), want = Math.max(0, Math.round(gold * 100));
    if (have === want) return null;
    const cur = m => { const d = m.data = m.data || {}; d.currency = Object.assign({ cp: '0', sp: '0', ep: '0', gp: '0', pp: '0' }, d.currency); return d.currency; };
    const gpc = c => Math.round((parseFloat(c.gp) || 0) * 100);
    if (want > have) { const c = cur(members[0]); c.gp = String((gpc(c) + want - have) / 100); }
    else {
      let owed = have - want;
      const take = m => { const c = cur(m); const g = gpc(c); const t = Math.min(g, owed); if (t > 0) { c.gp = String((g - t) / 100); owed -= t; } };
      members.forEach(m => { if (owed > 0) take(m); });
      members.forEach(m => { if (owed <= 0) return; const c = cur(m); let g = gpc(c);
        ['pp', 'ep', 'sp', 'cp'].forEach(k => { g += Math.round((parseFloat(c[k]) || 0) * TO_CP[k]); c[k] = '0'; }); c.gp = String(g / 100); take(m); });
    }
    return { from: have / 100, to: members.reduce((t, m) => t + coinsOf(m.data), 0) / 100 };
  }
  // For the sheet: bring a whole party object P ({members:[{id,data}], ...}) up to the
  // campaign. Returns true if anything was applied (then re-show the active sheet and save).
  function syncSheetParty(P) {
    api.lastSync = null;
    const pub = read(OUT, null); if (!pub || !P || !Array.isArray(P.members)) return false;
    // a first link (7. above): never linked, or linked to another module
    const fresh = !P.campaignModule || P.campaignModule !== pub.module;
    // An empty sheet (no name, not a saved character: a fresh browser before the party is loaded) is nobody (see 5.):
    // a party of only empty sheets does not link, so it takes no loot or coins; the party loaded or made later links.
    const real = P.members.filter(m => m.data && (String(m.data.name || '').trim() || m.data.charId));
    if (fresh && !real.length) return false;
    const takePurse = !!P.takePurse; delete P.takePurse;   // only for this link (7.)
    if (fresh) { P.campaignRev = 0; P.campaignSeq = 0; }
    // The party's numbers are from another run of publishing (see 6. above): a party file loaded into a browser
    // where this campaign started publishing afresh. It links again from the campaign's state.
    const restarted = P.campaignModule === pub.module && ((!!P.campaignEpoch && !!pub.epoch && P.campaignEpoch !== pub.epoch) || (P.campaignRev || 0) > pub.rev);
    if (restarted) P.campaignRev = 0;
    // a slot that holds a different character now takes nothing the campaign has for the one who left
    const other = (root.SRDEngine && root.SRDEngine.sheetReplaced) || (() => false);
    if ((P.campaignRev || 0) >= pub.rev && P.campaignModule === pub.module) {
      if (pub.epoch && !P.campaignEpoch) P.campaignEpoch = pub.epoch;
      // Caught up, yet a sheet is below its campaign level (↶ Undo put back a copy from before the level-up that a milestone
      // brought, ADVENTURE3-2): the level and Max HP come back from the campaign; nothing else is copied
      let raised = false;
      P.members.forEach(m => { const pm = pub.members && pub.members[m.id]; if (!pm || !m.data || other(pm, m.data) || num(pm.level) <= Math.max(1, num(m.data.level))) return;
        const d = campaignToSheet(m.data, pm); m.data = Object.assign({}, m.data, { level: d.level, appliedLevel: d.appliedLevel, maxHp: d.maxHp }); raised = true; });
      if (raised) api.lastSync = { levelOnly: true };
      return raised;
    }
    P.members.forEach(m => { const pm = pub.members[m.id]; if (pm && !other(pm, m.data || {})) m.data = campaignToSheet(m.data, pm); });
    if (fresh) {
      // the ledger before the link is not this party's: the loot is matched instead, and the coins to the purse
      reconcileItems({ members: real, usedItems: P.usedItems }, pub); P.campaignSeq = pub.seq || 0;
      // a party file loaded while the campaign runs (js/party.js importPartyData sets P.takePurse) takes the purse; at a
      // campaign's start the purse was just made from these sheets' coins, so they are left as they are
      const coins = takePurse ? matchPurse(real, pub.gold) : null;
      if (coins) api.lastSync = { coins };
      delete P.lastRest; delete P.restAhead;   // a rest from before the link is not the campaign's
    } else if (restarted) {
      reconcileItems(P, pub); P.campaignSeq = pub.seq || 0;   // the ledger is the new run's: the purse and the sheets' coins already agree
      // a rest the party told the earlier run about is not told again (this browser has no note that it was taken)
      if (P.lastRest && (!P.lastRest.at || P.lastRest.at < (pub.since || pub.at || 0))) { delete P.lastRest; delete P.restAhead; }
    } else P.campaignSeq = applyLedger(P.members, pub, P.campaignSeq);
    P.campaignRev = pub.rev; P.campaignModule = pub.module;
    if (pub.epoch) P.campaignEpoch = pub.epoch; else delete P.campaignEpoch;
    return true;
  }

  // ---------- 3. sheet -> campaign ----------
  const seenRest = () => read('soloDndBridgeSeen', {});
  function differs(c, d) {
    if (num(d.hp) !== c.hp || num(d.tempHp) !== (c.tempHp || 0) || num(d.hitDiceUsed) !== (c.hitDice ? c.hitDice.used : 0)) return true;
    if (num(d.level) > (c.level || 1)) return true;                 // leveled up on the sheet
    if (d.charId && c.charId !== d.charId) return true;             // the campaign learns which saved character this is
    if (Object.entries(d.spellSlots || {}).some(([l, s]) => num(s.max) && c.slots && c.slots[l] && num(s.used) !== c.slots[l].used)) return true;
    // a sheet level-up brought spell slots the campaign doesn't have yet (a new slot level, or more of one)
    if (num(d.level) >= (c.level || 0) && Object.entries(d.spellSlots || {}).some(([l, s]) => num(s.max) && (!c.slots || !c.slots[l] || num(s.max) !== num(c.slots[l].max)))) return true;
    const key = t => root.SRDEngine.trackerKey((t && t.name) || '');
    if ((d.trackers || []).some(t => t && c.resources && c.resources[key(t)] && num(t.max) && num(t.used) !== (c.resources[key(t)].used || 0))) return true;
    const a = Object.keys(d.conditions || {}).filter(k => d.conditions[k]).sort().join(), b = Object.keys(c.conditions || {}).sort().join();
    return a !== b;
  }
  // Returns what it did: { rested, synced: [ids] }.
  function pullSheet(game) {
    const done = { rested: null, synced: [] };
    const P = read(PARTY, null); const pub = read(OUT, null); const st = game.view();
    const cre = id => { try { return game.getCreature(id); } catch (e) { return null; } };   // a sheet member the campaign doesn't have is skipped
    if (!P || !pub || !st.campaign || P.campaignModule !== linkId(st.campaign)) return done;
    if (st.combat.active || (P.shared && P.shared.combat && P.shared.combat.active)) return done;
    if ((P.campaignRev || 0) !== pub.rev) return done; // the sheet hasn't caught up yet
    if (P.campaignEpoch && pub.epoch && P.campaignEpoch !== pub.epoch) return done; // its numbers are from another run: it links again first
    const seen = seenRest();
    if (P.lastRest && P.lastRest.at && P.lastRest.at !== seen.at && ['short', 'long'].includes(P.lastRest.kind)) {
      seen.at = P.lastRest.at; write('soloDndBridgeSeen', seen);
      const ids = (P.lastRest.ids || []).filter(id => cre(id));
      const whole = !ids.length || game.party().every(p => ids.includes(p.id) || p.away);
      const type = P.lastRest.kind === 'long' ? 'longRest' : 'shortRest';
      const r = game.dispatch(whole ? { type, force: true } : { type, actors: ids, force: true });   // part of the party: one rest, the clock moves once
      done.rested = r && !r.ok ? null : P.lastRest.kind;
      return done; // the rest is published back to the sheet; edits come next time
    }
    // campaign items used up or removed on the sheet (a potion drunk in a Battle view fight); which item each was is kept (seen.dropped)
    // so ↶ Undo on the sheet can have it given back
    (P.usedItems || []).forEach(x => {
      if (!x || !x.uid || !(pub.items || []).some(i => i.uid === x.uid)) return;
      const it = (((st.campaign.world || {}).items) || []).find(i => i.uid === x.uid);
      const r = game.dispatch({ type: 'dropItem', item: x.uid }); if (!r.ok) return;
      (done.dropped = done.dropped || []).push(x.uid);
      if (it) { const s = seenRest(); s.dropped = Object.fromEntries(Object.entries(Object.assign({}, s.dropped, { [x.uid]: it.id })).slice(-30)); write('soloDndBridgeSeen', s); }
    });
    // an item ↶ Undo put back on a sheet after the campaign had dropped it (js/undo.js keepUndone: campaignGive = its old uid): the party
    // gets it again, once; the next sync links the sheet's row to the new item (applyLedger)
    (P.members || []).forEach(m => ((m.data && Array.isArray(m.data.inventory) && m.data.inventory) || []).forEach(i => {
      if (!i || !i.campaignGive || i.campaign || !cre(m.id)) return;
      const s = seenRest(); if ((s.given || {})[i.campaignGive]) return;
      const r = game.dispatch({ type: 'giveItem', item: (s.dropped || {})[i.campaignGive] || i.name, to: m.id });
      if (r.ok) { s.given = Object.fromEntries(Object.entries(Object.assign({}, s.given, { [i.campaignGive]: Date.now() })).slice(-30)); write('soloDndBridgeSeen', s); (done.given = done.given || []).push(i.name); }
    }));
    const leveled = seen.leveled || {}; let noted = false;
    (P.members || []).forEach(m => {
      const c = cre(m.id); if (!c || c.kind !== 'pc' || !m.data) return;
      // the slot was given to another character: the newcomer goes into the campaign as their sheet says
      if (root.SRDEngine.sheetReplaced && root.SRDEngine.sheetReplaced(c, m.data)) {
        // an empty sheet (no name yet, not a saved character) is nobody: it does not take anyone's place. A fresh
        // browser shows one until the party file is loaded, and the campaign's character waits for that.
        if (!String(m.data.name || '').trim() && !m.data.charId) return;
        const r = game.dispatch({ type: 'syncCharacter', id: m.id, character: m.data, replace: true });
        if (r.ok) { done.synced.push(m.id); (done.replaced = done.replaced || []).push(m.id); }
        return;
      }
      // the sheet finished a level-up or a feature sync (P.leveled): the campaign takes the new features once
      const at = (P.leveled || {})[m.id]; const fresh = !!at && leveled[m.id] !== at;
      if (!fresh && !differs(c, m.data)) return;
      const r = game.dispatch({ type: 'syncCharacter', id: m.id, character: m.data, takeHp: true, takeUses: true });
      if (r.ok) { done.synced.push(m.id); if (fresh) { leveled[m.id] = at; noted = true; } }
    });
    if (noted) { const s = seenRest(); s.leveled = leveled; write('soloDndBridgeSeen', s); }
    return done;
  }

  // lastSync: what the last syncSheetParty did beyond the usual ({ coins: {from, to} } when a first link matched the purse)
  const api = root.SoloBridge = Object.assign(root.SoloBridge || {}, {
    FIGHTS, OUT, KEY: FIGHTS, lastSync: null,
    sheetCombatEnded, drain, pending: () => read(FIGHTS, []),
    snapshot, publish, unpublish, campaignToSheet, applyLedger, reconcileItems, matchPurse, syncSheetParty, pullSheet
  });
})(typeof window !== 'undefined' ? window : globalThis);
