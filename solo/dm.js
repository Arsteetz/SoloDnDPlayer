// =====================================================================
// DM MODE: the solo-play drawer for the character sheet (index.html)
//
// Press D (or the 🔮 DM button) to open a drawer on the right with six tabs:
//   Oracle      yes/no questions with the odds shown, keywords, NPC reactions
//   Events      random events, 6d12 exploration, encounters built from SRD monsters
//   Monsters    intentions, morale and the Toolbox AI for the computer's monsters
//   Generators  travel days, camps, fate, dungeons, caverns, cities, taverns,
//               quests, villains, NPCs, boons, banes, skill challenges, any table
//   Journal     "Previously…" recap, threads (quests, NPCs, clues, places), the full journal
//   Saves       the sheet's Save Files panel (export and import, Full Backup, Delete All Data), moved here from the
//               Character tab; without this file it stays on the Character tab
//
// The rules live in solo/solo.js (SRDEngine.createSolo). This file only draws
// the drawer and connects it to the sheet: it reads the party, writes results
// to the Adventure Log, adds monsters to the combat tracker, and plays monster
// turns with their intentions. The solo state is saved in this browser under
// localStorage "soloDndSolo".
//
// Sheet functions it wraps (all still run as before; the solo rules run after):
//   startCombat, endCombat, nextTurn, joinCombat, damageEnemy, partyLongRest,
//   autoMonsterTurn (replaced while Tactics is not "Sheet default").
// =====================================================================
(function () {
  'use strict';
  const E = window.SRDEngine;
  if (!E || !E.createSolo) { console.warn('DM Mode: solo/solo.js is not loaded.'); return; }
  const KEY = 'soloDndSolo', UIKEY = 'soloDndSoloUi';
  const G = name => (typeof window[name] === 'function' ? window[name] : null);
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = s => h(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/ ↳ /g, '<br>↳ ').replace(/\n/g, '<br>');
  const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const ICON = Object.assign({ oracle: '🔮', keyword: '🗝️', event: '⚡', npc: '🧑', quest: '📜', villain: '😈', travel: '🧭', camp: '⛺', fate: '🌅', explore: '🔦', dungeon: '🏚️', city: '🏙️', rumour: '👂', monster: '👹', module: '🗺️', scene: '🎬', challenge: '🧗', roll: '🎲', note: '📝', check: '✅', chapter: '📖' }, (E.solo && E.solo.ICON) || {});
  const INTENT = (E.solo && E.solo.INTENT_LABEL) || {};
  const sheet = () => typeof S !== 'undefined' && typeof P !== 'undefined';

  // ---------- UI state (not part of the game) ----------
  const ui = Object.assign({ open: false, tab: 'oracle', like: 'possible', area: 'room', diff: 'random', mirror: true, follow: true, playerView: false, kind: '', more: 0, settings: false, check: 'perception', react: 'persuasion', district: 'commerce' }, read(UIKEY) || {});
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function saveUi() { try { localStorage.setItem(UIKEY, JSON.stringify(ui)); } catch (e) { /* full or blocked */ } }

  // ---------- the solo engine instance ----------
  function partyList() {
    if (!sheet()) return [];
    return P.members.map(m => { const d = G('memberData') ? memberData(m) : (m.data || {}); return { id: m.id, name: d.name || 'Unnamed', level: parseInt(d.level, 10) || 1 }; });
  }
  const host = {
    party: partyList,
    // Rolls with the character on screen (the sheet's own roll, with advantage etc.), and says who rolled.
    check(skill) {
      if (!window.SoloEngine) return null;
      const isSkill = typeof SKILLS !== 'undefined' && SKILLS[skill];
      const total = SoloEngine.check(isSkill ? SKILLS[skill] : skill, isSkill ? skill : null);
      const me = partyList().find(m => sheet() && m.id === P.activeId);
      return { name: me ? me.name : 'You', total };
    }
  };
  const saved = read(KEY);
  const solo = E.createSolo(Object.assign({ host, journalCap: 1000 }, saved ? { state: saved } : {}));
  window.SoloDM = { solo, open: () => toggle(true), close: () => toggle(false), render: () => render(), leaveFight: (e, why) => leaveFight(e, why) };
  let saveTimer = null;
  function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(solo.toJSON())); if (window.saveOk) saveOk('DM Mode journal'); if (window.SoloFlow && SoloFlow.drawScene) SoloFlow.drawScene(); } catch (e) { if (window.saveFailed) saveFailed('DM Mode journal', e); else console.warn('DM Mode: could not save', e); } }, 150); }
  solo.on(entry => {
    persist();
    if (entry && ui.mirror && G('logMsg') && !entry.quiet) logMsg(`${ICON[entry.kind] || '🎲'} **${entry.title}**${entry.text ? ': ' + entry.text : ''}`);
    if (ui.open) render();
  });

  // ---------- small helpers ----------
  const T = id => solo.table(id);
  const W = () => solo.state.world;
  const liveEnemies = () => (sheet() ? S.enemies.filter(e => e.hp > 0) : []);
  const monsterOf = e => (e && e.monster && E.MONSTERS ? E.MONSTERS[e.monster] || E.MONSTERS[String(e.monster).replace(/^[a-z0-9]+:/i, '')] || null : null);
  const BOSSY = /\b(boss|chief|captain|lord|king|queen|leader|warlord|ancient|adult)\b/i;
  const isBoss = e => (e.boss !== undefined ? !!e.boss : BOSSY.test(e.name || ''));
  const view = e => { const m = monsterOf(e); return { id: e.id, name: e.name, hp: e.hp, maxHp: e.maxHp, cr: e.cr ?? (m && m.cr), type: m ? m.type : (e.type || ''), monster: e.monster, boss: isBoss(e), fearless: !!e.fearless }; };
  function oddsFor(orc, mod) {
    let y = 0, m = 0;
    for (let r = 1; r <= 20; r++) { const t = r + mod; const res = (orc.results.find(x => x[0] <= t && t <= x[1]) || orc.results[orc.results.length - 1])[2]; if (/^Yes/.test(res)) y++; else if (/^Maybe/i.test(res)) m++; }
    return { yes: y * 5, maybe: m * 5, no: 100 - (y + m) * 5 };
  }
  function abilityMod(ab) { try { return G('abilMod') ? abilMod(ab) : 0; } catch (e) { return 0; } }
  function skillMod(sk) { try { return G('skillTotal') ? skillTotal(sk).total : 0; } catch (e) { return 0; } }

  // ---------- the Adventure campaign (engine.html) ----------
  // One clock, one place, one journal: when a campaign is running on the Encounter Table, the drawer
  // follows its day, time and scene, and shows its oracle answers and threads next to the sheet's own.
  const GAME_KEY = 'soloDndEngineGame';
  let campRaw = null, camp = null;
  function campaign() {
    let raw = null; try { raw = localStorage.getItem(GAME_KEY); } catch (e) { /* blocked */ }
    if (raw === campRaw) return camp;
    campRaw = raw; camp = null;
    try {
      const st = raw && JSON.parse(raw); const c = st && st.campaign; if (!c) return null;
      const hours = c.hours || 0; const ev = (st.log || []).slice().reverse().find(e => e.type === 'scene');
      const place = ev ? String(ev.text).replace(/^📍\s*/, '').split(/ \(|\. /)[0] : c.scene || '';
      const slot = (c.solo && c.solo.solo) || {}; const mod = (E.MODULES || {})[c.module];
      camp = { module: c.module, title: (mod && mod.title) || String(c.module || 'campaign').toUpperCase(), day: 1 + Math.floor(hours / 24), hour: Math.floor(hours % 24), place,
        journal: (slot.journal || []).map(e => Object.assign({}, e, { id: 'c' + e.id, camp: true })), threads: (slot.threads || []).map(t => Object.assign({}, t, { id: 'c' + t.id, camp: true })) };
    } catch (e) { camp = null; }
    return camp;
  }
  const tod = hr => (E.solo && E.solo.timeOfDay ? E.solo.timeOfDay(hr) : hr >= 5 && hr < 12 ? 'morning' : hr < 17 && hr >= 12 ? 'afternoon' : hr >= 17 && hr < 21 ? 'evening' : 'night');
  function followCampaign() {
    const c = ui.follow !== false && campaign(); if (!c) return;
    const w = W(); w.day = c.day; w.time = tod(c.hour); if (c.place) w.place = c.place;
  }
  // both journals in one list, by day (the campaign's entries first within a day)
  function allEntries() { const c = ui.follow !== false && campaign(); const list = (c ? c.journal : []).concat(solo.state.journal); return list.map((e, i) => [e, i]).sort((a, b) => ((a[0].day || 0) - (b[0].day || 0)) || a[1] - b[1]).map(x => x[0]); }
  function allThreads() { const c = ui.follow !== false && campaign(); return solo.state.threads.concat(c ? c.threads : []); }
  window.addEventListener('storage', ev => { if (ev.key === GAME_KEY && ui.open) render(); });

  // ---------- putting monsters on the combat tracker ----------
  function spawn(monsters, why) {
    if (!sheet() || !E.monsterToEnemy) { alert('The SRD monster files are not loaded.'); return; }
    const added = [];
    (monsters || []).forEach(m => {
      // numbered like the Add box and campaign foes (js/combat.js freeFoeNames): a second goblin pair is Goblin 3, Goblin 4
      const names = freeFoeNames(String(m.name), m.count || 1);
      for (let i = 1; i <= (m.count || 1); i++) {
        const name = names[i - 1];
        const id = G('newId') ? newId() : Date.now() + Math.floor(Math.random() * 1e6);
        const e = Object.assign(E.monsterToEnemy(m.slug, { id, name }), { init: '' });
        if (m.boss) e.boss = true;
        S.enemies.push(e); added.push(e);
        if (S.combat.active && G('joinCombat')) joinCombat(e);
      }
    });
    if (!S.enemies.some(e => e.id === S.targetId && e.hp > 0)) S.targetId = (S.enemies.find(e => e.hp > 0) || {}).id || null;
    G('renderEnemies') && renderEnemies(); G('renderPlay') && renderPlay(); G('saveData') && saveData();
    if (added.length) {
      const dist = T('tsat1.monster_distance') ? solo.roll('tsat1.monster_distance') : null;
      solo.add('monster', why || 'Monsters appear', `${added.map(e => e.name).join(', ')} join the scene${dist ? '. Distance: ' + dist.text : ''}.`, {});
    }
    return added;
  }
  // A monster that flees or surrenders leaves the fight without breaking the turn order.
  function leaveFight(e, why) {
    if (why === 'fled' && window.Reactions && Reactions.flees && Reactions.flees(e)) return;   // cut down as it ran (js/reactions.js)
    const i = S.combat.order.findIndex(o => o.id === e.id);
    if (i >= 0) { S.combat.order.splice(i, 1); if (i <= S.combat.turn) S.combat.turn--; }
    // keep a record so the end-of-fight report (js/battle.js) still tells the campaign who fled or surrendered
    (S.leftFight = S.leftFight || []).push({ ...e, fled: why === 'fled', surrendered: why !== 'fled' });
    S.enemies = S.enemies.filter(x => x.id !== e.id);
    if (S.targetId === e.id) S.targetId = (S.enemies.find(x => x.hp > 0) || {}).id || null;
    solo.thread('monster', `${e.name} (${why})`, why === 'fled' ? 'Fled the fight. It may come back, warn the others, or lie in wait.' : 'Surrendered. A captive you can question, ransom or let go.', { monster: e.monster, hp: e.hp, maxHp: e.maxHp });
    G('renderEnemies') && renderEnemies(); G('renderPlay') && renderPlay(); G('saveData') && saveData();
  }

  // ---------- monster turns (Toolbox AI, oracle or the sheet's own) ----------
  // (a, e): with the foe, the dice it would roll now (js/monsters.js M.attackAvg: a Goat's Ram is 1, or 1d4 after its run-up)
  const attackAvg = (a, e) => window.Monsters && Monsters.attackAvg ? Monsters.attackAvg(a, e) : (a.damage || []).filter(d => !d.alt && !d.if).reduce((s, d) => s + (E.dice ? E.dice.average(d.dice) : 0), 0);
  // the Toolbox AI spent its action on something other than attacks (js/monsters.js action economy)
  const useAction = (e, what) => { if (window.Monsters && Monsters.useAction) Monsters.useAction(e, what); };
  function playMonster(e, sheetTurn) {
    const orig = ORIG.autoMonsterTurn;
    if (!sheet() || !e || !S.combat.active || e.hp <= 0) { if (sheetTurn) endTurnSoon(); return; }
    // "Sheet default" tactics skip the Toolbox AI, but a creature whose intention is to flee still flees (below)
    const fleeing = !e.fearless && solo.mind && (solo.mind(e.id) || {}).tag === 'flee';
    if (solo.settings.tactics === 'engine' && orig && !fleeing) return orig(e);
    const r = G('enemyRestrictions') ? enemyRestrictions(e) : { blocked: {} };
    // anything the conditions rules block is handled by the sheet's own turn
    if ((r.blocked.action || r.blocked.attack) && orig) return orig(e);
    if (!fleeing && window.Monsters && Monsters.shakeAwake && Monsters.shakeAwake(e)) { if (sheetTurn) endTurnSoon(1100); persist(); return; }   // wakes an ally from a hero's Sleep (js/monsters.js)
    let targets = P.members.filter(m => memberUp(m) && (!G('canAttackTarget') || canAttackTarget(r, m.id)));
    if ((!targets.length || !(e.attacks || []).length) && orig) return orig(e);
    // Hidden characters (js/hide.js): it aims at someone it can see; when everyone is hidden from it, its action is a Search
    if (window.Hide) { const seen = Hide.seenBy(e, targets); if (!seen.length) { Hide.search(e.id); if (sheetTurn) endTurnSoon(1100); return; } targets = seen; }
    if (window.Monsters) targets = Monsters.spare(targets);      // not a hero its own side put to sleep, while there is another
    // Held by a character (js/grapple.js): it breaks free with its action, or fights the one holding it
    if (window.Grapple) { if (Grapple.foeTurn(e)) { if (sheetTurn) endTurnSoon(1100); return; } targets = Grapple.targetsFor(e, targets); }
    if (e.conditions && e.conditions.prone && !r.blocked.standUp) foeStandsUp(e);     // js/party.js
    const m = monsterOf(e);
    const bow = (e.attacks || []).some(a => a.kind === 'ranged');     // with a bow in hand, that is what it shoots with, not a thrown dagger
    const plan = solo.monsterTurn(view(e), {
      hp: e.hp, maxHp: e.maxHp, humanoid: /humanoid/i.test((m && m.type) || ''), engaged: !!(window.Range && Range.dist && targets.some(t => Range.dist(e, t.id) <= 5)),
      attacks: (e.attacks || []).map(a => ({ name: a.name, avg: window.Monsters && Monsters.attackReady && !Monsters.attackReady(e, a) ? 0 : attackAvg(a, e), ranged: a.kind === 'ranged' || (!bow && canShoot(a)) })),
      targets: targets.map(t => { const hp = memberHP(t); return { id: t.id, name: memberName(t), hp: hp.hp, maxHp: hp.max }; }),
      allies: liveEnemies().filter(x => x.id !== e.id).length, fearless: !!e.fearless
    });
    // Fearless creatures (worgs, constructs, undead, oozes) never flee or surrender
    if (e.fearless && (plan.action === 'flee' || plan.action === 'surrender' || /flees|surrender/i.test(plan.text || ''))) {
      const mind = solo.mind ? solo.mind(e.id) : null; if (mind) { delete mind.fled; delete mind.surrendered; if (['flee', 'curious', 'stalk', 'ranged'].includes(mind.tag)) { mind.tag = 'attack'; mind.text = 'Fearless: it fights to the death.'; } }
      const t = targets[Math.floor(Math.random() * targets.length)];
      plan.action = 'attack'; plan.targetId = t && t.id; plan.attackIndex = 0; plan.text = `${e.name} is fearless and fights on.`;
    }
    if (plan.action === 'attack' && plan.targetId) describeShot(e, plan, targets);
    persist();
    let wait = 900;
    // attached to a hero and its attach rules out every attack (a Stirge): no "attacks" line, a save ability first, then its drain action or it holds on
    const on = plan.action === 'attack' && window.Monsters && Monsters.attachedOnly ? Monsters.attachedOnly(e, targets) : null;
    if (plan.action === 'flee' || plan.action === 'surrender') leaveFight(e, plan.action === 'flee' ? 'fled' : 'captive');
    else if (on) { const pre = Monsters.autoBefore(e, targets, on[0].id); if (!(pre && pre.action)) Monsters.attachedTurn(e); wait = 1400; }
    else if (plan.action === 'attack' && plan.targetId) {
      logMsg(`🧠 ${plan.text}${plan.nonlethal ? ' *It wants you alive: a blow that drops you knocks you out.*' : ''}`);
      // a ready breath weapon or save ability first, then the attacks, then what its Multiattack adds (js/monsters.js)
      const pre = window.Monsters ? Monsters.autoBefore(e, targets, plan.targetId) : null;
      const n = window.Monsters ? Monsters.routine(e, plan.attackIndex || 0, targets, plan.targetId, pre) : 0;
      if (window.Monsters && !(pre && pre.action)) Monsters.autoAfter(e, targets, plan.targetId);
      wait = 1100 * Math.max(1, n);
      if (plan.reinforce && e.monster) { solo.state.reinforce = (solo.state.reinforce || []).concat([{ slug: e.monster, name: (m && m.name) || e.name, round: S.combat.round + (plan.reinforce.inRounds || 2) }]); }
    } else if (plan.action === 'help' && shove(e, plan, targets)) { wait = 1400; useAction(e, 'a shove'); }
    else {
      const dodge = plan.action === 'dodge' && S.combat.active && G('foeDodge');     // js/combat.js: the Dodge protects it until its next turn
      if (dodge) foeDodge(e);
      logMsg(`🧠 ${plan.text || e.name + ' holds.'}${dodge ? ' *Until its next turn, attack rolls against it have Disadvantage and it has Advantage on Dexterity saves.*' : ''}`); useAction(e, plan.action === 'dodge' ? 'Dodge' : plan.action === 'hold' ? 'held' : ''); if (plan.stalk && window.Range && Range.foeStalk) Range.foeStalk(e); }
    G('renderEnemies') && renderEnemies(); G('renderPlay') && renderPlay(); G('saveData') && saveData();
    if (sheetTurn) endTurnSoon(wait);
    if (ui.open) render();
  }
  // A plan to shoot ("backs off and fires", "keeps its distance"...) is checked against where the foe stands (js/range.js), so the
  // line in the log says what it then does: a foe with a hero next to it uses a melee attack if it has one (a ranged attack there has
  // Disadvantage), one that has to come closer to shoot says so, and only one already at range "keeps its distance".
  // An attack the foe can make from a distance: a ranged one, or a melee weapon it can throw (Spear, Javelin: kind melee_or_ranged).
  // The same answer as the engine games' planner gives (attackList in solo/solo.js).
  function canShoot(a) {
    if (!a) return false; if (/ranged/i.test(a.kind || '')) return true;
    const R = window.Range; return a.kind === 'melee' && !!(R && R.foeReach && R.foeReach(a).thrown);
  }
  function describeShot(e, plan, targets) {
    const R = window.Range; const atks = e.attacks || []; const atk = atks[plan.attackIndex || 0];
    // Only an attack that is ranged and nothing else is a "shot": a Spear or Javelin (melee_or_ranged) is a melee attack up close.
    const shot = a => /ranged/i.test(a.kind || '') && !/melee/i.test(a.kind || '');
    if (!R || !R.dist || !atk) return;
    const tail = (String(plan.text || '').match(/\s*\[AI[^\]]*\]\.?$/) || [''])[0].replace(/\.$/, '');
    const say = t => { plan.text = `${e.name} ${t}${tail}.`; };
    if (!shot(atk)) {
      // A thrown weapon chosen to keep away: the line says whether it is thrown, used in melee, or carried closer first.
      if (!canShoot(atk) || !/backs off|falls back|keeps its distance|takes cover/.test(plan.why || '')) return;
      const t = memberById(plan.targetId); if (!t) return;
      const c = R.foeCtx ? R.foeCtx(e, atk, t.id) : null;
      if (R.foeInRange && !R.foeInRange(e, atk, t.id)) say(`moves up to throw ${atk.name}`);
      else if (c && c.ranged) say(`keeps its distance and throws ${atk.name}`);
      else say(`has ${memberName(t)} within reach and uses ${atk.name} in melee`);
      return;
    }
    const next = targets.find(t => { const d = R.dist(e, t.id); return d !== null && d <= 5; });
    if (next) {
      const melee = atks.map((a, i) => ({ a, i })).filter(x => !shot(x.a) && !/^multiattack/i.test(x.a.name || '')).sort((x, y) => attackAvg(y.a, e) - attackAvg(x.a, e))[0];
      if (melee) { plan.attackIndex = melee.i; plan.targetId = next.id; say(`has ${memberName(next)} in its face and uses ${melee.a.name} instead of shooting`); }
      else say(`can't get clear of ${memberName(next)} and fires at point-blank range`);
      return;
    }
    const t = memberById(plan.targetId);
    const inRange = t && R.foeInRange ? R.foeInRange(e, atk, t.id) : true;
    if (!inRange) say(`moves up to get a shot with ${atk.name}`);
    else if (/backs off|falls back|keeps its distance|takes cover/.test(plan.why || '')) say(`keeps its distance and fires ${atk.name}`);
  }
  // Toolbox "shove so an ally can strike" as a real Shove (2024): Str or Dex save vs 8 + Str mod + PB, Prone on a failure.
  function shove(e, plan, targets) {
    const t = memberById(plan.targetId) || targets[0]; const m = monsterOf(e);
    if (!t || !window.SoloEngine || !E.rules) return false;
    const pd = G('memberData') ? memberData(t) : {}; if (pd.conditions && pd.conditions.prone) return false;
    const dc = 8 + E.rules.mod(m ? m.abilities.str : 10) + E.rules.pbForCR(e.cr ?? (m && m.cr) ?? 0);
    logMsg(`🤼 **${e.name}** tries to shove ${memberName(t)} prone so an ally can strike (save DC ${dc}).`);
    if (t.id !== P.activeId && G('switchMember')) switchMember(t.id, true);
    const sb = ab => { try { return G('saveBonus') ? saveBonus(ab) : 0; } catch (x) { return 0; } };
    const total = SoloEngine.save(sb('str') >= sb('dex') ? 'str' : 'dex');
    if (total < dc) { if (G('setCondition')) setCondition('prone', true, e.name); logMsg(`${memberName(t)} is knocked **Prone**.`); }
    else logMsg(`${memberName(t)} keeps their footing.`);
    return true;
  }
  function reinforcements() {
    const due = (solo.state.reinforce || []).filter(x => x.round <= S.combat.round);
    if (!due.length) return;
    solo.state.reinforce = solo.state.reinforce.filter(x => x.round > S.combat.round);
    due.forEach(x => spawn([{ slug: x.slug, name: x.name, count: 1 }], 'Reinforcements arrive'));
  }

  // ---------- hooks into the sheet ----------
  const ORIG = {};
  function wrap(name, after, before) {
    const f = G(name); if (!f) return;
    ORIG[name] = f;
    window[name] = function () { const ctx = before ? before.apply(this, arguments) : undefined; const res = f.apply(this, arguments); try { after && after(res, arguments, ctx); } catch (err) { console.error('DM Mode:', name, err); } return res; };
  }
  function installHooks() {
    if (!sheet()) return;
    wrap('startCombat', () => { if (S.combat.active) { solo.startCombat(liveEnemies().map(view)); solo.state.reinforce = []; persist(); } });
    wrap('endCombat', () => { solo.endCombat(); solo.state.reinforce = []; persist(); });
    wrap('nextTurn', (res, args, r0) => { if (S.combat.active && S.combat.round > r0) { solo.newRound(); reinforcements(); persist(); } }, () => S.combat.round);
    wrap('joinCombat', (res, args) => { const e = args[0]; if (e && solo.state.combat) { solo.state.combat.ids.push(String(e.id)); solo.intention(view(e), { boss: isBoss(e) }); } });
    wrap('damageEnemy', (res, args, before) => { const e = args[0]; if (e && before > e.hp) solo.monsterHurt(view(e), before - e.hp, e.hp <= 0); }, e => (e ? e.hp : 0));
    wrap('partyLongRest', () => { if (solo.settings.fateRolls) solo.fate(); });
    // An attack rolled on the creature's own turn (by hand, or by the sheet's default tactics) ends an intention to keep away
    wrap('enemyAttack', (res, args) => {
      const e = S.enemies.find(x => x.id === args[0]), a = e && e.attacks && e.attacks[args[1]], cur = S.combat.active && S.combat.order[S.combat.turn];
      if (e && a && cur && cur.id === e.id && solo.attacked && solo.attacked(e.id, a.kind === 'ranged' || !!(window.Range && Range.foeCtx && Range.foeCtx(e, a, args[2]).ranged))) { persist(); if (window.Battle && Battle.render) Battle.render(); }
    });
    const orig = G('autoMonsterTurn');
    if (orig) { ORIG.autoMonsterTurn = orig; window.autoMonsterTurn = e => playMonster(e, true); }
  }

  // ---------- actions found in results (checks, saves, damage, encounters…) ----------
  const ACTS = {};
  function actionsOf(e) {
    const d = e.data || {}; const list = [];
    const take = r => { if (!r) return; (r.actions || []).forEach(a => list.push(a)); (r.children || []).forEach(take); if (r.type === 'encounter' && r.encounter) list.push({ type: 'spawn', encounter: r.encounter, label: `⚔️ Add ${r.encounter.monsters.map(m => (m.count > 1 ? m.count + '× ' : '') + m.name).join(', ')} to combat` }); };
    take(d.result); (d.results || []).forEach(take); (d.actions || []).forEach(a => list.push(a)); (d.children || []).forEach(take);
    if (d.encounter && (d.encounter.monsters || []).length) list.push({ type: 'spawn', encounter: d.encounter, label: '⚔️ Add to combat' });
    solo.findActions(e.text).forEach(a => list.push(a));
    const seen = new Set();
    return list.filter(a => { const k = a.label; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function runAction(a, entry) {
    const src = entry ? entry.title : 'Solo';
    if (a.type === 'check' || a.type === 'save') {
      if (!window.SoloEngine) return;
      const ab = a.ability || (typeof SKILLS !== 'undefined' && SKILLS[a.skill]) || 'wis';
      const total = a.type === 'save' ? SoloEngine.save(ab) : SoloEngine.check(ab, a.skill || null);
      const ok = total >= a.dc;
      solo.add('check', a.label, `${ok ? '✅ Success' : '❌ Failure'} (${total === -99 ? 'automatic failure' : total} vs DC ${a.dc})`, { total, dc: a.dc, ok });
    } else if (a.type === 'damage') {
      const r = G('rollDice') ? rollDice(a.dice) : { total: E.dice.roll(Math.random, a.dice).total, text: a.dice };
      G('logMsg') && logMsg(`🩸 ${src}: ${r.text} = **${r.total}** ${a.damageType || ''} damage`);
      G('damagePlayer') && damagePlayer(r.total, src);
    } else if (a.type === 'encounter') buildEnc(a.difficulty);
    else if (a.type === 'spawn') spawn(a.encounter.monsters, src);
    else if (a.type === 'quest') solo.quest();
    else if (a.type === 'npc') solo.npc();
    else if (a.type === 'clue') solo.logRoll(W().env === 'dungeon' && T('tsat1.dgn.clue') ? 'tsat1.dgn.clue' : T('tsat1.wild.clue') ? 'tsat1.wild.clue' : 'generic.clue', { kind: 'event', title: 'Clue' });
    else if (a.type === 'roll') solo.logRoll(a.table, { kind: 'roll' });
    else if (a.type === 'dungeon') solo.dungeonStart();
  }
  function buildEnc(diff) {
    const env = W().env === 'wilderness' ? W().terrain : W().env === 'urban' ? 'urban' : 'dungeon';
    const enc = solo.buildEncounter(diff || ui.diff, { env });
    solo.add('event', 'Encounter', enc.text, { encounter: enc });
    return enc;
  }

  // ---------- drawing ----------
  let root, body, saves = null, savesHome = null;
  function build() {
    const css = document.querySelector('link[href$="solo/dm.css"]');
    if (!css) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'solo/dm.css'; document.head.appendChild(l); }
    root = document.createElement('aside'); root.id = 'dmDrawer'; root.className = 'dm-drawer'; root.setAttribute('aria-label', 'DM Mode');
    root.innerHTML = `<div class="dm-head"><strong>🔮 DM Mode</strong><span id="dmWorld" class="muted"></span><span class="spacer"></span>
      <button class="mini-btn ghost" data-act="settings" title="Solo settings" aria-label="Solo settings">⚙️</button><button class="mini-btn ghost" data-act="close" title="Close (D)" aria-label="Close (D)">✕</button></div>
      <nav class="dm-tabs">${[['oracle', '🔮 Oracle'], ['events', '⚡ Events'], ['monsters', '👹 Monsters'], ['gen', '🎲 Generators'], ['journal', '📓 Journal'], ['saves', '💾 Saves']].map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}</nav>
      <div class="dm-body" id="dmBody"></div>`;
    document.body.appendChild(root);
    body = root.querySelector('#dmBody');
    // the Save Files panel lives here, out of sight while another tab is shown (its inputs keep working)
    saves = document.getElementById('saveFilesPanel');
    if (saves) { savesHome = document.createElement('div'); savesHome.hidden = true; savesHome.id = 'saveFilesHome'; document.body.appendChild(savesHome); savesHome.appendChild(saves); }
    const hc = document.querySelector('.header-controls');
    if (hc) { const b = document.createElement('button'); b.className = 'dm-open-btn'; b.title = 'DM Mode: oracle, events, monsters, generators, journal and save files (press D)'; b.textContent = 'DM tools'; b.setAttribute('aria-keyshortcuts', 'D'); b.onclick = () => toggle(); const tools = document.getElementById('sceneTools'), more = hc.querySelector('#moreBtn'); if (tools) tools.appendChild(b); else hc.insertBefore(b, more ? more.closest('.menu-wrap') : hc.querySelector('#saveStatus')); }   // UI-04: beside Open map on Play (UI-01: else before More)
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('toggle', ev => { const d = ev.target; if (d.dataset && d.dataset.th) { ui.openTh = ui.openTh || {}; if (d.open) ui.openTh[d.dataset.th] = 1; else delete ui.openTh[d.dataset.th]; saveUi(); } }, true);
    root.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'dmQ') { ev.preventDefault(); ACT.ask(); } if (ev.key === 'Enter' && ev.target.id === 'dmNote') { ev.preventDefault(); ACT.note(); } if (ev.key === 'Enter' && ev.target.id === 'dmThreadName') { ev.preventDefault(); ACT.addThread(); } });
    document.addEventListener('keydown', ev => {
      const t = ev.target; const typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      // D waits while a button has keyboard focus or a pop-up is open (the same rule as the battle keys)
      const modal = document.getElementById('modalOverlay'), modalOpen = modal && modal.style.display === 'flex';
      const kbControl = typeof focusByKey !== 'undefined' && focusByKey && t && t !== document.body && t.matches && t.matches('button, a[href], summary, [role="button"], [role="checkbox"]');
      if ((ev.key === 'd' || ev.key === 'D') && !modalOpen && !kbControl && !(typeof shortcutsOn === 'function' && !shortcutsOn())) { ev.preventDefault(); toggle(); }
      else if (ev.key === 'Escape' && ui.open && !(document.getElementById('modalOverlay') && document.getElementById('modalOverlay').style.display === 'flex')) toggle(false);
    });
    document.body.classList.toggle('dm-player-view', !!ui.playerView);
    toggle(!!ui.open, true);
  }
  function toggle(open, quiet) {
    ui.open = open === undefined ? !ui.open : open; saveUi();
    root.classList.toggle('open', ui.open); document.body.classList.toggle('dm-open', ui.open);
    if (ui.open) render();
  }
  function render() {
    if (!root || !ui.open) return;
    const w = W();
    followCampaign();
    const c = ui.follow !== false && campaign();
    root.querySelector('#dmWorld').textContent = `${c ? '📚 ' + c.title + ' · ' : ''}Day ${w.day} · ${w.time} · ${w.place || (w.env === 'wilderness' ? w.terrain : w.env)}`;
    root.querySelectorAll('.dm-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
    const scroll = body.scrollTop;
    if (saves && saves.parentNode === body) savesHome.appendChild(saves);
    body.innerHTML = (ui.settings ? settingsHTML() : '') + (TABS[ui.tab] || TABS.oracle)();
    if (saves && ui.tab === 'saves') body.appendChild(saves);
    body.scrollTop = scroll;
  }
  function entryHTML(e, o = {}) {
    if (!e) return '';
    const acts = actionsOf(e); ACTS[e.id] = acts;
    const used = (ui.used || {});
    let head = '';
    if (e.kind === 'oracle' && e.data && e.data.answer) {
      const yes = /^Yes/.test(e.data.answer), maybe = /^Maybe/.test(e.data.answer);
      head = `<div class="dm-answer ${yes ? 'yes' : maybe ? 'maybe' : 'no'}">${h(e.data.answer)}</div><div class="muted">${h(e.data.dice || '')}${e.data.likeName ? ' · ' + h(e.data.likeName) : ''}</div>`;
    }
    const text = e.kind === 'oracle' && e.data && e.data.answer ? (e.text.replace(e.data.answer, '').trim() + (e.data.hint ? '\n' + e.data.hint : '') + ((e.data.children || []).length ? '\n' + e.data.children.map(c => `${c.name}: ${solo.flatText(c)}`).join('\n') : '')) : e.text;
    return `<div class="dm-entry k-${h(e.kind)}${o.big ? ' big' : ''}">
      <div class="dm-entry-h"><span>${ICON[e.kind] || '🎲'}</span><b>${h(e.title)}</b><span class="spacer"></span><span class="muted tiny-inline" ${e.camp ? 'title="From the Adventure campaign"' : ''}>${e.camp ? '📚 ' : ''}Day ${h(e.day)}${e.place ? ' · ' + h(e.place) : ''}</span></div>
      ${head}${text ? `<div class="dm-entry-t">${md(text)}</div>` : ''}
      ${acts.length ? `<div class="dm-acts">${acts.map((a, i) => `<button class="mini-btn" data-act="entry" data-e="${h(e.id)}" data-i="${i}" ${used[e.id + ':' + i] ? 'disabled' : ''}>${h(a.label)}</button>`).join('')}</div>` : ''}
    </div>`;
  }
  const lastOf = kinds => { const j = allEntries(); for (let i = j.length - 1; i >= 0; i--) if (kinds.includes(j[i].kind)) return j[i]; return null; };
  const opt = (v, l, cur) => `<option value="${h(v)}"${String(v) === String(cur) ? ' selected' : ''}>${h(l)}</option>`;
  const btn = (act, label, title, extra = '') => `<button class="mini-btn" data-act="${act}" ${extra} title="${h(title || '')}">${label}</button>`;
  const has = id => !!T(id);

  const TABS = {
    saves() { return ''; },   // the Save Files panel is put in after (render)
    oracle() {
      const orcs = solo.oracles(); const orc = orcs[solo.settings.oracle] || orcs.tsat2 || orcs.generic;
      const likes = E.solo.LIKELIHOOD.map(([k, l]) => { const mod = orc.mods[k] ?? 0; const o = oddsFor(orc, mod); return `<button class="dm-like${ui.like === k ? ' active' : ''}" data-act="like" data-v="${k}" title="d20 ${mod >= 0 ? '+' : '−'} ${Math.abs(mod)}: Yes ${o.yes}%${o.maybe ? ', Maybe ' + o.maybe + '%' : ''}, No ${o.no}%"><span>${h(l.replace(' (50/50)', ''))}</span><small>${o.yes}% yes</small></button>`; }).join('');
      const skills = typeof NAMES !== 'undefined' ? Object.entries(NAMES) : [['perception', 'Perception']];
      const npcs = allThreads().filter(t => t.kind === 'npc' && t.status === 'open');
      return `<div class="dm-sec">
        <div class="inline-group"><input type="text" id="dmQ" placeholder="Ask a yes/no question… (Enter)"><button class="primary" data-act="ask" style="flex:0 0 auto">Ask</button></div>
        <div class="dm-likes">${likes}</div>
        <div class="muted">${h(orc.name)} · d20${orc.nat1 ? ' · a natural 1 or 20 interrupts' : ''}</div>
        <div class="inline-group" style="margin-top:6px">${btn('kw', '🗝️ 2 keywords', 'Two random words to read into the answer', 'data-n="2"')}${btn('kw', '🗝️ 3', 'Three words', 'data-n="3"')}${btn('notice', '👀 Notice anything?', 'TSAT2: is there something else here?')}</div>
        <div class="inline-group" style="margin-top:2px"><span class="muted" style="flex:0 0 auto">Or let a check set the odds:</span><select id="dmCheck">${skills.map(([k, l]) => opt(k, l, ui.check)).join('')}</select>${btn('checkAsk', '🎲 Roll &amp; ask', 'TSAT2: roll the skill for the character on screen; the total picks the likelihood')}</div>
      </div>
      ${entryHTML(lastOf(['oracle', 'keyword']), { big: true })}
      <div class="dm-sec"><div class="section-label" style="margin-top:0">NPC REACTION <span class="muted">(TSAT1: d20 + their mood + your modifier)</span></div>
        <div class="inline-group"><select id="dmNpc">${opt('', 'Someone (mood 0)', '')}${npcs.map(t => opt(t.id, `${t.name}${t.data && t.data.npc ? ' · ' + t.data.npc.emotion + ' ' + (t.data.npc.emotionMod >= 0 ? '+' : '') + t.data.npc.emotionMod : ''}`, '')).join('')}</select>
        <select id="dmReact">${['persuasion', 'deception', 'intimidation', 'performance', 'cha'].map(k => opt(k, k === 'cha' ? 'Charisma' : cap(k), ui.react)).join('')}</select>${btn('react', '🤝 Do they agree?', 'Uses the character on screen')}</div>
      </div>
      ${allEntries().length ? `<div class="dm-sec"><div class="section-label" style="margin-top:0">RECENT ANSWERS</div>${allEntries().filter(e => e.kind === 'oracle').slice(-5, -1).reverse().map(e => `<div class="dm-mini"><b>${h(e.title)}</b> → ${h((e.data && e.data.answer) || e.text)}</div>`).join('') || '<div class="muted">None yet.</div>'}</div>` : ''}`;
    },
    events() {
      const w = W(); const terr = Object.keys(solo.ENV_MONSTERS || {}).filter(k => !['wilderness', 'urban', 'dungeon'].includes(k));
      return `<div class="dm-sec"><div class="inline-group">
          <label class="muted">Where <select id="dmEnv">${['wilderness', 'urban', 'dungeon'].map(k => opt(k, cap(k), w.env)).join('')}</select></label>
          ${w.env === 'wilderness' ? `<label class="muted">Terrain <select id="dmTerrain">${terr.map(k => opt(k, cap(k), w.terrain)).join('')}</select></label>` : ''}
          <input type="text" id="dmPlace" placeholder="Place name" value="${h(w.place || '')}"></div>
        <div class="inline-group">${btn('event', '⚡ Random event', 'An event, an encounter or story seeds for where you are')}${btn('encRoll', '🗺️ Encounter table', 'Roll on the encounter table for this environment')}${btn('scene', '🎬 New scene', 'Does the scene go as expected? (chaos ' + (solo.settings.sceneChaos || 3) + ' in 10)')}</div>
      </div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">EXPLORE AN AREA <span class="muted">(TSAT2 6d12)</span></div>
        <div class="inline-group"><select id="dmArea">${[['room', 'Room'], ['roomSpecial', 'Special room'], ['passage', 'Passage'], ['wild', 'Wilderness'], ['wildSpecial', 'Special wilderness']].map(([k, l]) => opt(k, l, ui.area)).join('')}</select>${btn('explore', '🔦 Explore', 'Monsters, clues, features, NPCs, treasure and events in one roll')}</div>
      </div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">ENCOUNTER BUILDER <span class="muted">(SRD monsters, party level ${h(solo.partyLevels().join('/'))})</span></div>
        <div class="inline-group">${['easy', 'medium', 'hard', 'deadly', 'random'].map(k => btn('enc', cap(k), `Build a ${k} encounter`, `data-v="${k}"`)).join('')}</div>
      </div>
      ${entryHTML(lastOf(['event', 'explore', 'scene', 'monster']), { big: true })}`;
    },
    monsters() {
      const st = solo.settings; const c = solo.state.combat; const list = sheet() ? S.enemies : [];
      const status = e => { const p = e.maxHp ? e.hp / e.maxHp : 1; return e.hp <= 0 ? 'Down' : p >= 1 ? 'Unhurt' : p > 0.5 ? 'Hurt' : p > 0.25 ? 'Bloodied' : 'Near death'; };
      const gone = solo.state.threads.filter(t => t.kind === 'monster' && t.status === 'open');
      return `<div class="dm-sec">
        <div class="inline-group">
          <label class="muted"><input type="checkbox" data-set="autoMonsters" ${sheet() && P.autoMonsters ? 'checked' : ''}> 🤖 Monsters play themselves</label>
          <label class="muted">Tactics <select data-set="tactics">${opt('toolbox', 'Toolbox AI (intentions + menace)', st.tactics)}${opt('oracle', 'Ask the oracle each turn', st.tactics)}${opt('engine', 'Sheet default (random target)', st.tactics)}</select></label>
          <label class="muted"><input type="checkbox" data-set="morale" ${st.morale !== false ? 'checked' : ''}> Morale (flee, surrender)</label>
        </div>
        ${c ? `<div class="muted">Round ${h(c.round)} · Menace ${h(c.menace)} (+${h(c.x)} per hit)${(solo.state.reinforce || []).length ? ' · reinforcements coming' : ''}</div>` : '<div class="muted">Intentions are rolled when combat starts. Add monsters from Events or the tracker.</div>'}
      </div>
      <div class="dm-sec">${list.length ? list.map(e => { const mind = solo.mind(e.id); return `<div class="dm-mon${e.hp <= 0 ? ' down' : ''}">
          <div class="dm-mon-h"><b>${isBoss(e) ? '👑 ' : ''}${h(e.name)}</b><span class="muted">CR ${h(e.cr ?? '?')}</span><span class="spacer"></span><span class="dm-hp" title="${h(e.hp + '/' + e.maxHp)}"><span class="dm-hp-num">${h(e.hp)}/${h(e.maxHp)}</span><span class="dm-hp-word">${status(e)}</span></span></div>
          <div class="dm-mon-b">${mind ? `<span class="dm-badge i-${h(mind.tag)}" title="${h(mind.text || '')}">${h(INTENT[mind.tag] || mind.tag)}</span>` : '<span class="muted">No intention yet</span>'}
          ${e.hp > 0 ? btn('monTurn', '🧠 Play its turn', 'Decide and roll this monster’s action now', `data-id="${e.id}"`) + btn('monMind', '🎲 Re-roll intention', '', `data-id="${e.id}"`) + btn('monBoss', isBoss(e) ? 'Not boss' : '👑 Boss', 'Bosses roll higher on the intention and reaction tables', `data-id="${e.id}"`) : ''}</div>
          ${mind && mind.text ? `<div class="muted dm-mind">${h(mind.text)}</div>` : ''}</div>`; }).join('') : '<div class="muted">No monsters on the tracker.</div>'}</div>
      ${gone.length ? `<div class="dm-sec"><div class="section-label" style="margin-top:0">FLED &amp; CAPTIVES</div>${gone.map(t => `<div class="dm-mini">${h(t.name)} ${btn('threadClose', '✓', 'Close', `data-id="${t.id}"`)}</div>`).join('')}</div>` : ''}`;
    },
    gen() {
      const w = W(); const dg = solo.state.dungeon;
      const terr = Object.keys(solo.ENV_MONSTERS || {}).filter(k => !['wilderness', 'urban', 'dungeon'].includes(k));
      const modes = ((T('tsat1.travel_modes') || {}).rows || []).map(r => r[0]);
      const districts = Object.keys(solo.tables()).filter(k => k.startsWith('tsat2.city.dist.')).map(k => k.split('.').pop());
      const all = Object.entries(solo.tables()).filter(([k, t]) => !/^do\./.test(k) && (t.rows || t.list || t.groups || t.parts || t.columns)).sort((a, b) => (a[1].name || a[0]).localeCompare(b[1].name || b[0]));
      return `<div class="dm-sec"><div class="section-label" style="margin-top:0">TRAVEL &amp; CAMP</div>
        <div class="inline-group"><select data-world="terrain">${terr.map(k => opt(k, cap(k), w.terrain)).join('')}</select>
          <select data-world="population">${['low', 'medium', 'high'].map(k => opt(k, cap(k) + ' population', w.population)).join('')}</select>
          <select data-world="season">${['spring', 'summer', 'autumn', 'winter'].map(k => opt(k, cap(k), w.season)).join('')}</select>
          ${modes.length ? `<select data-world="mode">${modes.map(k => opt(k.toLowerCase(), k, w.mode)).join('')}</select>` : ''}</div>
        <div class="inline-group">${btn('travel', '🧭 Travel one day', 'Weather, fate, encounters on the road, settlements, camp')}${btn('camp', '⛺ Camp', 'Find a campsite (Survival) and see if the night is quiet')}${btn('fate', '🌅 Fate', 'Morning fate rolls for each party member')}${btn('weather', '🌦️ Weather', '')}</div></div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">DUNGEON ${dg ? `<span class="muted">${h(dg.name)} · room ${h(dg.roomsSeen)}/${h(dg.roomsTotal)} · ${h(dg.activity)}</span>` : ''}</div>
        <div class="inline-group">${btn('dgn', '🏚️ New dungeon', '', 'data-v="start"')}${btn('dgn', '🚪 Room', '', 'data-v="room"')}${btn('dgn', '➡️ Passage', '', 'data-v="passage"')}${has('tsat1.dgn.door') ? btn('dgn', 'Door', '', 'data-v="door"') : ''}${has('tsat1.dgn.stairs') ? btn('dgn', 'Stairs', '', 'data-v="stairs"') : ''}${has('tsat1.dgn.secret_door') ? btn('dgn', 'Secret door', '', 'data-v="secret_door"') : ''}${has('tsat1.dgn.trap') ? btn('dgn', '⚠️ Trap', '', 'data-v="trap"') : ''}</div>
        ${has('tsat2.cave.tunnel') ? `<div class="inline-group">${btn('cave', '🕳️ Cave entrance', '', 'data-v="start"')}${btn('cave', 'Tunnel', '', 'data-v="tunnel"')}${btn('cave', 'Cavern', '', 'data-v="cavern"')}</div>` : ''}</div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">TOWN &amp; CITY</div>
        <div class="inline-group">${districts.length ? `<select id="dmDistrict">${districts.map(k => opt(k, cap(k.replace(/_/g, ' ')) + ' district', ui.district)).join('')}</select>` : ''}${btn('city', '🏙️ Walk the streets', 'Street, activity, events and encounters')}</div>
        <div class="inline-group">${btn('tavern', '🍺 Tavern', 'Name, details and rumours')}${btn('rumour', '👂 Rumour', '')}${has('tsat2.city.landmark') ? btn('table', '🏛️ Landmark', '', 'data-v="tsat2.city.landmark"') : ''}${has('tsat2.city.citizens') ? btn('table', '🧑‍🤝‍🧑 Citizens', '', 'data-v="tsat2.city.citizens"') : ''}</div></div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">PEOPLE &amp; PLOT</div>
        <div class="inline-group">${btn('npc', '🧑 NPC', 'Race, job, mood and a name; tracked as a thread')}${btn('quest', '📜 Quest', 'A quest hook with keywords; tracked as a thread')}${btn('villain', '😈 Villain', '')}${has('tsat2.relic_name') ? btn('table', '🗡️ Relic', '', 'data-v="tsat2.relic_name"') : ''}</div>
        <div class="inline-group">${btn('challenge', '🧗 Skill challenge', '')}${has('tsat2.boons') ? btn('table', '🍀 Boon', '', 'data-v="tsat2.boons"') : ''}${has('tsat2.banes') ? btn('table', '💀 Bane', '', 'data-v="tsat2.banes"') : ''}${has('tsat2.items') ? btn('table', '🎒 Item', '', 'data-v="tsat2.items"') : ''}</div></div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">ANY TABLE <span class="muted">(${all.length})</span></div>
        <div class="inline-group"><select id="dmTable">${all.map(([k, t]) => opt(k, `${t.name || k}${t.source ? ' · ' + t.source : ''}`, ui.table)).join('')}</select>${btn('anyTable', '🎲 Roll', '')}</div></div>
      ${entryHTML(lastOf(['travel', 'camp', 'fate', 'dungeon', 'city', 'npc', 'quest', 'villain', 'rumour', 'challenge', 'roll', 'note']), { big: true })}`;
    },
    journal() {
      const all = allEntries(); const rc = recap(8); const kinds = [...new Set(all.map(e => e.kind))];
      const entries = all.filter(e => !ui.kind || e.kind === ui.kind);
      const shown = entries.slice(-(30 + (ui.more || 0))).reverse();
      const threads = allThreads().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.status === 'open' ? -1 : 1) - (b.status === 'open' ? -1 : 1));
      return `<div class="dm-sec dm-recap"><div class="section-label" style="margin-top:0">PREVIOUSLY…</div>
          ${rc.recent.length ? rc.recent.map(e => `<div class="dm-mini">${ICON[e.kind] || '•'} <b>${h(e.title)}</b>${e.text ? ': ' + h(e.text.split('\n')[0].slice(0, 140)) : ''}</div>`).join('') : '<div class="muted">Nothing has happened yet.</div>'}
          <div class="inline-group" style="margin-top:6px">${btn('recapLog', '📜 Post recap to the log', '')}${btn('randThread', '🎯 Which thread?', 'Pick a random open thread: what this event ties into')}${btn('closeChapter', '📖 Close the chapter', 'Fold older entries into a short "Story so far" and archive finished threads (offers a download first)')}</div></div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">THREADS</div>
        ${threads.length ? threads.map(t => `<details class="dm-thread ${t.status}" data-th="${t.id}"${(ui.openTh || {})[t.id] ? ' open' : ''}><summary>${t.pinned ? '📌 ' : ''}<span class="dm-badge">${h(t.kind)}</span> ${h(t.name)}${t.status !== 'open' ? ' <span class="muted">(closed)</span>' : ''}</summary>
            ${t.notes ? `<div class="dm-entry-t">${md(t.notes)}</div>` : ''}
            <div class="dm-acts">${t.camp ? '<span class="muted">📚 From the Adventure campaign</span>' : btn('threadPin', t.pinned ? 'Unpin' : '📌 Pin', '', `data-id="${t.id}"`) + (t.status === 'open' ? btn('threadClose', '✓ Close', '', `data-id="${t.id}"`) : btn('threadOpen', '↺ Reopen', '', `data-id="${t.id}"`)) + btn('threadDel', '✕', 'Delete', `data-id="${t.id}"`)}</div></details>`).join('') : '<div class="muted">Quests, NPCs, clues and places you meet appear here.</div>'}
        <div class="inline-group" style="margin-top:6px"><select id="dmThreadKind" style="flex:0 0 90px">${['quest', 'npc', 'clue', 'place', 'villain', 'monster'].map(k => opt(k, cap(k), 'quest')).join('')}</select><input type="text" id="dmThreadName" placeholder="New thread…">${btn('addThread', '+', 'Add')}</div></div>
      <div class="dm-sec"><div class="section-label" style="margin-top:0">JOURNAL <span class="muted">(${all.length}${all.length > solo.state.journal.length ? ', 📚 = from the Adventure campaign' : ''})</span></div>
        <div class="inline-group"><input type="text" id="dmNote" placeholder="Write a note… (Enter)">${btn('note', '📝', 'Add note')}<select id="dmKind" style="flex:0 0 110px">${opt('', 'Everything', ui.kind)}${kinds.map(k => opt(k, cap(k), ui.kind)).join('')}</select></div>
        ${shown.map(e => entryHTML(e)).join('')}
        ${entries.length > shown.length ? btn('more', 'Show older', '') : ''}
        <div class="inline-group" style="margin-top:8px">${btn('export', '⬇️ Export', 'Download the solo journal, threads and settings')}<label class="mini-btn" style="cursor:pointer">⬆️ Import<input type="file" id="dmImport" accept=".json" style="display:none"></label>${btn('copy', '📋 Copy as text', '')}</div></div>`;
    }
  };
  // "Previously…" over both journals
  function recap(n) {
    const all = allEntries(); const recent = all.filter(e => !['keyword', 'monster', 'check', 'chapter'].includes(e.kind)).slice(-n);
    const story = all.filter(e => e.kind === 'chapter').slice(-1)[0]; if (story) recent.unshift(story);
    return { recent, open: allThreads().filter(t => t.status === 'open') };
  }
  function settingsHTML() {
    const st = solo.settings; const orcs = solo.oracles();
    return `<div class="dm-sec dm-settings"><div class="section-label" style="margin-top:0">SETTINGS <span class="muted">${solo.hasPrivate() ? '· book tables loaded' : '· generic tables (solo/tables-private.js not found)'}</span></div>
      <div class="inline-group"><label class="muted">Oracle <select data-set="oracle">${Object.entries(orcs).filter(([k]) => k !== 'npc').map(([k, o]) => opt(k, o.name, st.oracle)).join('')}</select></label>
        <label class="muted">Scene chaos <select data-set="sceneChaos">${[1, 2, 3, 4, 5, 6].map(n => opt(n, n + ' in 10', st.sceneChaos)).join('')}</select></label></div>
      <div class="inline-group"><label class="muted"><input type="checkbox" data-set="keywordOnTwist" ${st.keywordOnTwist ? 'checked' : ''}> Keywords on "and/but" answers</label>
        <label class="muted"><input type="checkbox" data-set="fateRolls" ${st.fateRolls ? 'checked' : ''}> Fate rolls after a Long Rest</label></div>
      <div class="inline-group"><label class="muted"><input type="checkbox" data-ui="mirror" ${ui.mirror ? 'checked' : ''}> Write results to the Adventure Log</label>
        <label class="muted" title="Use the 📚 Adventure campaign's day, time and scene, and show its oracle answers and threads here"><input type="checkbox" data-ui="follow" ${ui.follow !== false ? 'checked' : ''}> Follow the Adventure campaign</label>
        ${(() => { let on = true; try { on = (JSON.parse(localStorage.getItem('soloDndFlowUi') || '{}') || {}).tips !== false; } catch (e) { /* default on */ } return window.SoloFlow ? `<label class="muted" title="The Next step line above the Act, Ask and Scene tabs on Play"><input type="checkbox" id="sfTipsOn" ${on ? 'checked' : ''} onchange="SoloFlow.tips(this.checked)"> Show next-step tips</label>` : ''; })()}
        ${typeof shortcutsOn === 'function' ? `<label class="muted" title="One-key shortcuts: in a fight 1 to 0, Space (end turn), B, [ and ], ?, F1 to F4; D opens DM tools. Off: use the buttons (Tab moves between them)."><input type="checkbox" id="shortcutsOn" ${shortcutsOn() ? 'checked' : ''} onchange="setShortcuts(this.checked)"> Keyboard shortcuts</label>` : ''}
        <label class="muted"><input type="checkbox" data-ui="playerView" ${ui.playerView ? 'checked' : ''}> Player view (hide enemy HP)</label></div></div>`;
  }

  // ---------- clicks ----------
  const ACT = {
    close: () => toggle(false),
    settings: () => { ui.settings = !ui.settings; saveUi(); render(); },
    like: el => { ui.like = el.dataset.v; saveUi(); render(); },
    ask() { const q = (document.getElementById('dmQ') || {}).value || ''; solo.ask(q.trim() || 'Yes or no?', ui.like); },
    kw: el => solo.keywords(+el.dataset.n || 2),
    notice: () => solo.notice(),
    checkAsk() {
      const sk = document.getElementById('dmCheck').value; ui.check = sk; saveUi();
      const r = host.check(sk); if (!r) return;
      const like = solo.likelihoodFromCheck(r.total);
      const q = (document.getElementById('dmQ') || {}).value || `Does the ${(typeof NAMES !== 'undefined' && NAMES[sk]) || sk} check turn something up?`;
      ui.like = like; saveUi(); solo.ask(q, like);
    },
    react() {
      const id = document.getElementById('dmNpc').value; const how = document.getElementById('dmReact').value; ui.react = how; saveUi();
      const t = allThreads().find(x => x.id === id); const npc = t && t.data && t.data.npc;
      const pcMod = how === 'cha' ? abilityMod('cha') : skillMod(how);
      solo.npcReaction({ name: t ? t.name : 'the NPC', emotionMod: npc ? npc.emotionMod || 0 : 0, pcMod, question: `Does ${t ? t.name : 'the NPC'} agree? (${how === 'cha' ? 'Charisma' : cap(how)} ${pcMod >= 0 ? '+' : ''}${pcMod})` });
    },
    event: () => solo.randomEvent({ env: W().env }),
    encRoll: () => solo.encounterRoll(W().env),
    scene: () => solo.sceneCheck({ title: `New scene${W().place ? ': ' + W().place : ''}` }),
    explore() { ui.area = document.getElementById('dmArea').value; saveUi(); solo.explore(ui.area, { env: W().env === 'wilderness' ? W().terrain : undefined }); },
    enc: el => { ui.diff = el.dataset.v; saveUi(); buildEnc(el.dataset.v); },
    monTurn: el => { const e = S.enemies.find(x => String(x.id) === el.dataset.id); playMonster(e, false); },
    monMind: el => { const e = S.enemies.find(x => String(x.id) === el.dataset.id); if (e) { solo.intention(view(e), { reroll: true, boss: isBoss(e) }); persist(); render(); } },
    monBoss: el => { const e = S.enemies.find(x => String(x.id) === el.dataset.id); if (e) { e.boss = !isBoss(e); solo.intention(view(e), { reroll: true, boss: e.boss }); G('saveData') && saveData(); persist(); render(); } },
    travel: () => solo.travelDay({}),
    camp: () => solo.campNight(),
    fate: () => solo.fate(),
    weather: () => solo.add('note', 'Weather', `${solo.weather()} (${W().season}, ${W().terrain})`),
    dgn: el => (el.dataset.v === 'start' ? solo.dungeonStart() : solo.dungeonStep(el.dataset.v)),
    cave: el => solo.caveStep(el.dataset.v),
    city() { const d = document.getElementById('dmDistrict'); if (d) { ui.district = d.value; saveUi(); } solo.cityStep({ district: d ? d.value : undefined }); },
    tavern: () => solo.tavern(),
    rumour: () => solo.rumour(),
    table: el => solo.logRoll(el.dataset.v, { kind: 'roll' }),
    anyTable() { const id = document.getElementById('dmTable').value; ui.table = id; saveUi(); solo.logRoll(id, { kind: 'roll' }); },
    npc: () => solo.npc(),
    quest: () => solo.quest(),
    villain: () => solo.villain(),
    challenge: () => solo.skillChallenge(),
    entry(el) {
      const a = (ACTS[el.dataset.e] || [])[+el.dataset.i]; if (!a) return;
      const entry = solo.state.journal.find(x => x.id === el.dataset.e);
      if (a.type === 'spawn' || a.type === 'damage') { ui.used = ui.used || {}; ui.used[el.dataset.e + ':' + el.dataset.i] = true; saveUi(); }
      runAction(a, entry); render();
    },
    recapLog() { const rc = recap(8); if (G('logMsg')) logMsg(`📜 **Previously…**\n${rc.recent.map(e => `• ${e.title}${e.text ? ': ' + e.text.split('\n')[0].slice(0, 160) : ''}`).join('\n')}${rc.open.length ? `\n**Open threads:** ${rc.open.map(t => t.name).join(', ')}` : ''}`); },
    closeChapter() {
      const title = prompt('Close the chapter: older journal entries become one "Story so far" entry, and finished threads are archived.\n\nName the chapter (optional):', '');
      if (title === null) return;
      if (confirm('Download a copy of the full journal first?')) ACT.export();
      solo.compact({ keep: 10, title: title.trim(), chapterEnd: true, force: true });
    },
    randThread() { const t = solo.randomThread(); solo.add('note', 'Which thread?', t ? `${t.name} (${t.kind})` : 'No open threads.'); },
    threadPin: el => { const t = solo.state.threads.find(x => x.id === el.dataset.id); if (t) solo.updateThread(t.id, { pinned: !t.pinned }); },
    threadClose: el => solo.updateThread(el.dataset.id, { status: 'closed' }),
    threadOpen: el => solo.updateThread(el.dataset.id, { status: 'open' }),
    threadDel: el => { if (confirm('Delete this thread?')) solo.removeThread(el.dataset.id); },
    addThread() { const n = document.getElementById('dmThreadName').value.trim(); if (n) solo.thread(document.getElementById('dmThreadKind').value, n, ''); },
    note() { const n = document.getElementById('dmNote').value.trim(); if (n) solo.note('Note', n); },
    more: () => { ui.more = (ui.more || 0) + 30; render(); },
    export() {
      const blob = new Blob([JSON.stringify(solo.toJSON(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Solo_Journal.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    copy() {
      const txt = solo.state.journal.map(e => `Day ${e.day} · ${e.title}${e.text ? ': ' + e.text : ''}`).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => solo.add('note', 'Copied', 'The journal is on the clipboard.', {}, { quiet: true }), () => alert('Copy failed: your browser blocked the clipboard.'));
    }
  };
  // The 🧭 Solo flow bar on 🎲 Play (js/soloflow.js) runs the drawer's own rules through here: SoloDM.run(fn) calls
  // fn(solo, ACT) with the results always written to the Adventure Log (whatever the Write-to-log setting says),
  // then saves and redraws the drawer. SoloDM.show(tab) opens the drawer on a tab. An ACT handler takes { dataset }.
  Object.assign(window.SoloDM, {
    run(fn) { const was = ui.mirror; ui.mirror = true; followCampaign(); try { return fn(solo, ACT); } finally { ui.mirror = was; persist(); render(); } },
    show(tab) { if (tab && TABS[tab]) { ui.tab = tab; ui.more = 0; saveUi(); } toggle(true); },
    world: () => W(),
    // the Play screen's scene panel (js/soloflow.js): scene chaos and the open threads, the campaign's included
    scene: () => ({ chaos: solo.settings.sceneChaos || 3, threads: allThreads().filter(t => t.status === 'open') })
  });
  function onClick(ev) {
    const tab = ev.target.closest('[data-tab]'); if (tab) { ui.tab = tab.dataset.tab; ui.more = 0; saveUi(); render(); return; }
    const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return;
    const f = ACT[b.dataset.act]; if (!f) return;
    followCampaign();
    try { f(b); } catch (err) { console.error('DM Mode:', err); alert('DM Mode: ' + err.message); }
    persist(); render();
  }
  function onChange(ev) {
    const t = ev.target;
    if (t.dataset.set) {
      const k = t.dataset.set; const v = t.type === 'checkbox' ? t.checked : (/^\d+$/.test(t.value) ? +t.value : t.value);
      if (k === 'autoMonsters') { G('setAutoMonsters') ? setAutoMonsters(v) : (P.autoMonsters = v); }
      else solo.settings[k] = v;
      if (k === 'oracle' && window.SoloFlow) SoloFlow.draw();   // the Solo flow's likelihoods show this oracle's odds
    } else if (t.dataset.ui) { ui[t.dataset.ui] = t.checked; if (t.dataset.ui === 'playerView') document.body.classList.toggle('dm-player-view', t.checked); saveUi(); }
    else if (t.dataset.world) solo.state.world[t.dataset.world] = t.value;
    else if (t.id === 'dmEnv') solo.state.world.env = t.value;
    else if (t.id === 'dmTerrain') solo.state.world.terrain = t.value;
    else if (t.id === 'dmPlace') solo.state.world.place = t.value.trim();
    else if (t.id === 'dmKind') { ui.kind = t.value; ui.more = 0; saveUi(); }
    else if (t.id === 'dmImport' && t.files && t.files[0]) {
      const fr = new FileReader();
      fr.onload = () => { try { const d = JSON.parse(fr.result); if (!d || !Array.isArray(d.journal)) throw new Error('not a solo journal file'); if (!confirm('Replace the solo journal, threads and settings with this file?')) return; localStorage.setItem(KEY, JSON.stringify(d)); location.reload(); } catch (err) { alert('Import failed: ' + err.message); } };
      fr.readAsText(t.files[0]); return;
    } else return;
    persist(); render();
  }

  function start() { installHooks(); build(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
