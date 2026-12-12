// =====================================================================
// BATTLE VIEW (BG3-style). When combat starts, the Play tab becomes one
// combat screen: turn-order portraits on top, the party on the left, a
// stage of enemy cards in the middle, the log in a drawer, and a hotbar
// along the bottom with the action economy (Action, Bonus Action,
// Reaction, movement).
//
// Pick, then point: click an attack (or press its number), valid targets
// light up with the hit chance and damage, click one to fire. Esc cancels.
//
// This file only adds a layer. The rules stay in combat.js / magic.js /
// play.js: it calls rollAttack, castSpell, useFeature, nextTurn and so on,
// and wraps a few of them to track and spend the action economy.
//
// Shared with js/features-ui.js (window.FX), all optional:
//   FX.costOf(trackerOrSpell)  -> 'action' | 'bonus' | 'reaction' | 'free'
//   FX.attackPreview(w, target) -> { toHit, dmg, min, max, critRange, notes[] }
//   FX.attacksPerAction()       -> attacks per Attack action (Extra Attack)
//   FX.extraActions()           -> [{ id, name, cost, text, run() }]
//   S.turnUse = { action, bonus, reaction, move, attacks, extraActions, dashes } (booleans: true = used)
//   Battle.grant('action' | 'bonus' | 'attack', n)  e.g. Action Surge
// =====================================================================
(function () {
  'use strict';
  const B = window.Battle = {
    armed: null, last: null, filter: 'all', expanded: {}, lastHP: {}, help: false,
    get on() { return !!(S.combat && S.combat.active) && !B.classic; },
    classic: (() => { try { return localStorage.getItem('soloDndClassic') === '1'; } catch (e) { return false; } })(),
    logOpen: (() => { try { return localStorage.getItem('soloDndBattleLog') !== '0'; } catch (e) { return true; } })()
  };
  const has = n => typeof window[n] === 'function';
  const FXo = () => window.FX || null;

  // ---------- turn economy ----------
  const fresh = () => ({ action: false, bonus: false, reaction: false, move: 0, attacks: 0, extraActions: 0, dashes: 0, dodging: false });
  function turns() { return P.battleTurns || (P.battleTurns = {}); }
  function turnOf(id) { const t = turns(); if (!t[id]) t[id] = fresh(); return t[id]; }
  function bindTurn() { if (P.activeId) S.turnUse = turnOf(P.activeId); }
  B.turn = () => { bindTurn(); return S.turnUse; };
  B.grant = (kind, n = 1) => {
    const t = B.turn();
    if (kind === 'action') t.extraActions += n;      // before the turn's action too (Action Surge first, then attack: two actions)
    else if (kind === 'bonus') t.bonus = false;
    else if (kind === 'attack') t.attacks += n;
    else if (kind === 'reaction') t.reaction = false;
    render();
  };
  const currentId = () => S.combat.active ? (S.combat.order[S.combat.turn] || {}).id : null;
  const myTurn = () => S.combat.active && currentId() === P.activeId;
  const activeAuto = () => activeMember()?.control === 'auto';

  function speedNow() {
    const r = pcRestrictions();
    if (r.blocked.move) return 0;
    { const ride = window.Mounts ? Mounts.rideSpeed() : null; if (ride !== null) return ride; }   // riding: the mount's Speed is your movement (js/mounts.js)
    const sheet = sheetBaseSpeed();
    // feature speed (Fast Movement, Unarmored Movement, toggles such as a +10 ft stance): js/features-ui.js
    const fx = FXo(); let bonus = 0; try { const v = fx && fx.speed ? parseInt(fx.speed()) : NaN; if (!isNaN(v)) bonus = v - sheet; } catch (e) {}
    return Math.max(0, (r.speed !== undefined ? r.speed : sheet) + bonus);
  }
  // A feature that Dashes or Disengages (Cunning Action, Step of the Wind, Adrenaline Rush): js/features-ui.js calls this.
  B.featureMove = (kind, label) => {
    if (!S.combat.active) return;
    const t = B.turn();
    if (kind === 'dash') t.dashes = (t.dashes || 0) + 1;
    if (kind === 'disengage' || /step of the wind/i.test(label || '')) t.disengaged = true;
    render();
  };
  const moveBudget = () => speedNow() * (1 + (B.turn().dashes || 0));
  B.moveLeft = () => S.combat.active ? Math.max(0, moveBudget() - B.turn().move) : Infinity;   // out of combat you can walk anywhere
  B.myTurn = () => myTurn(); B.currentId = () => currentId(); B.activeAuto = () => activeAuto();
  B.speedNow = () => speedNow();          // js/terrain.js: special speeds move with it
  function attacksPerAction() {
    const fx = FXo(); if (fx && fx.attacksPerAction) { const n = parseInt(fx.attacksPerAction()); if (n > 0) return n; }
    if (slowedNow() || !S.trackers.some(t => /^Extra Attack/.test(t.name))) return 1;      // Slow: one attack
    const cls = $('charClass').value, L = charLevel();
    return cls === 'Fighter' ? (L >= 20 ? 4 : L >= 11 ? 3 : 2) : 2;
  }

  // What something costs to use.
  function costOf(obj, kind) {
    if (kind === 'spell') { const k = spellCastCost(obj); if (k) return k; }
    const fx = FXo();
    if (fx && fx.costOf) { try { const c = fx.costOf(obj); if (c) return c; } catch (e) {} }
    if (obj.cost) return obj.cost;
    const txt = `${obj.castTime || ''} ${obj.desc || obj.text || ''}`;
    if (/\bbonus action\b/i.test(txt)) return 'bonus';
    if (/\breaction\b/i.test(txt) && !/\bno reactions?\b/i.test(txt)) return 'reaction';
    if (kind === 'spell') {
      const n = String(obj.name || '').toLowerCase();
      if (REACTION_SPELLS.includes(n)) return 'reaction';
      if (BONUS_SPELLS.includes(n)) return 'bonus';
      return 'action';
    }
    if (/\b(as an|an|the|a|magic|take one additional) action\b|\bmagic action\b/i.test(txt) && !/additional action/i.test(txt)) return 'action';
    return 'free';
  }
  // Casting times of common SRD spells, used when the spell has no cost of its own.
  const REACTION_SPELLS = ['shield', 'counterspell', 'hellish rebuke', 'feather fall', 'absorb elements'];
  const BONUS_SPELLS = ['healing word', 'mass healing word', 'misty step', 'spiritual weapon', "hunter's mark", 'hex', 'shield of faith', 'expeditious retreat', 'sanctuary', 'divine favor',
    'searing smite', 'thunderous smite', 'wrathful smite', 'branding smite', 'blinding smite', 'staggering smite', 'banishing smite', 'ensnaring strike', 'hail of thorns', 'magic weapon', 'flame blade', 'shillelagh'];
  // Casting time from the spell itself, the SRD spell list, or the common-spell lists above.
  function spellCastCost(s) {
    const ct = s.castTime || spellData(s)?.castTime;
    if (ct === 'action' && window.Metamagic && Metamagic.on('Quickened Spell')) return 'bonus';     // armed Quickened Spell (js/metamagic.js)
    if (ct === 'bonus' || ct === 'reaction' || ct === 'action') return ct;
    const n = String(s.name || '').toLowerCase();
    if (REACTION_SPELLS.includes(n)) return 'reaction';
    if (BONUS_SPELLS.includes(n)) return 'bonus';
    return null;
  }
  const slugOf = n => String(n || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function spellData(s) { const D = window.SRDEngine && SRDEngine.SPELLS; return D ? D[s.slug || slugOf(s.name)] || null : null; }
  B.spellData = spellData;
  const COST_LABEL = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', free: 'Free', move: 'Movement' };
  const COST_MARK = { action: '●', bonus: '▲', reaction: '◆', free: '○', move: '➜' };

  // Why this cost can't be paid right now (null = it can). Only enforced during combat.
  // Slow on the hero (js/spellrules.js): no Reactions, and an action or a Bonus Action a turn, not both
  const slowedNow = () => (S.effects || []).some(x => x.mods && x.mods.slowed);
  function costWhy(cost) {
    if (!S.combat.active) return null;
    const t = B.turn();
    if (cost === 'free') return null;
    if (cost === 'reaction') return t.reaction ? 'Reaction already used this round' : slowedNow() ? 'slowed (Slow): no Reactions' : null;
    if (!myTurn()) return 'Not your turn';
    if (cost === 'action') return t.action && !t.extraActions ? 'Action already used this turn' : slowedNow() && t.bonus ? 'slowed (Slow): the Bonus Action was taken this turn, so no action' : null;
    if (cost === 'bonus') return t.bonus ? 'Bonus Action already used this turn' : slowedNow() && t.action ? 'slowed (Slow): the action was taken this turn, so no Bonus Action' : null;
    return null;
  }
  function spend(cost) {
    if (!S.combat.active) return;
    const t = B.turn();
    if (cost === 'action') { if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; }
    else if (cost === 'bonus') t.bonus = true;
    else if (cost === 'reaction') t.reaction = true;
  }
  B.costWhy = costWhy; B.spend = spend;   // weapon-set switches and the extra Light-weapon attack (js/equipment.js)
  // Haste (js/spellrules.js): one more action a turn, only Attack (one attack), Dash, Disengage, Hide or Utilize
  const HASTE_KEYS = ['dash', 'disengage', 'hide', 'utilize'];
  const hasteLeft = () => { const t = B.turn(); return !t.haste && (S.effects || []).some(x => x.mods && x.mods.hasted); };
  const mainUsed = () => { const t = B.turn(); return t.action && !t.extraActions; };
  B.hasteLeft = () => S.combat.active && hasteLeft();
  function attackWhy() {
    if (!S.combat.active) return null;
    const t = B.turn();
    if (!myTurn()) return 'Not your turn';
    if (t.attacks > 0) return null;
    if (mainUsed() && hasteLeft()) return null;
    return costWhy('action');
  }
  function spendAttack() {
    if (!S.combat.active) return;
    const t = B.turn();
    if (t.attacks > 0) { t.attacks--; return; }
    if (mainUsed() && hasteLeft()) {
      // the action was a Dash, Disengage... that Haste allows: that one counts as the Haste action, this Attack as the main one
      if (t.mainHaste) { t.haste = true; t.mainHaste = false; t.attacks = attacksPerAction() - 1; return; }
      t.haste = true; t.attacks = 0; logMsg(`⚡ ${$('charName').value || 'You'} attack${$('charName').value ? 's' : ''} with the Haste action (one attack only).`); return;
    }
    spend('action'); t.attacks = attacksPerAction() - 1;
  }
  // Restriction (conditions) reason for a cost kind.
  function condWhy(cost) {
    const r = pcRestrictions();
    if (cost === 'action') return r.blocked.action || null;
    if (cost === 'bonus') return r.blocked.bonus || null;
    if (cost === 'reaction') return r.blocked.reaction || null;
    return null;
  }
  function refuse(why) {
    logMsg(`🚫 ${why}.`);
    const hud = document.querySelector('.bt-hud'); if (hud) { hud.classList.remove('shake'); void hud.offsetWidth; hud.classList.add('shake'); }
    render();
  }

  // ---------- wrappers around the sheet's actions ----------
  const lastLog = () => { const l = $('log') && $('log').lastElementChild; return l ? l.textContent : ''; };

  wrap('rollAttack', (o, [id]) => {
    if (!S.combat.active) return o(id);
    const extra = !!(window.Equip && Equip.bonusAttack);   // the extra attack of two Light weapons: a Bonus Action (js/equipment.js)
    const nick = extra && !!Equip.nickAttack;              // ... or part of the Attack action with the Nick mastery
    const why = extra ? (B.turn().lightExtra ? 'The extra Light-weapon attack was already made this turn' : nick ? condWhy('action') : costWhy('bonus') || condWhy('bonus')) : attackWhy(); if (why) return refuse(why);
    const target = currentTarget();
    const blocked = pcAttackBlock(target?.id);
    const before = target ? target.hp : null;
    const res = o(id);
    if (!blocked && S.weapons.some(w => w.id === id)) { if (extra) { if (!nick) spend('bonus'); B.turn().lightExtra = true; } else spendAttack(); B.last = { kind: 'weapon', id }; resultFlash(target, before); }
    render(); return res;
  });
  wrap('castSpell', (o, [id, opts]) => {
    const s = S.spells.find(x => x.id === id);
    if (!S.combat.active || !s) return o(id, opts);
    const rep = !!(opts && opts.repeat);
    const cost = rep ? ((spellData(s) || {}).repeat || 'bonus') : (window.Ready && Ready.releasing === id ? 'reaction' : divineOf(s) ? 'free' : costOf(s, 'spell'));     // a readied spell is released with the Reaction (js/ready.js)
    const why = costWhy(cost) || condWhy(cost) || (rep ? null : slotWhy(s)); if (why) return refuse(`Can't ${rep ? 'attack with' : 'cast'} ${s.name}: ${why}`);
    const cardUses = () => (S.trackers || []).reduce((a, t) => a + (parseInt(t.used) || 0), 0);   // a card that counts casts without a slot (Star Map: three of them) still has its free cast after one
    const used = Object.values(S.spellSlots).reduce((a, x) => a + (x.used || 0), 0), free0 = freeOf(s), cards0 = cardUses();
    const blocked = blockReason(pcRestrictions(), [cost]);
    const res = o(id, opts);
    const after = Object.values(S.spellSlots).reduce((a, x) => a + (x.used || 0), 0), wasFree = free0 && (!freeOf(s) || cardUses() > cards0);   // cast with its once-per-Long-Rest free use
    if (after > used && myTurn()) B.turn().slotSpell = true;
    if (!blocked && ((res !== false && (rep || !spellLevelNum(s.level) || after > used || wasFree)) || (window.Spells && Spells.countered))) spend(cost);   // a countered spell still took its action
    render(); return res;
  });
  // 2024 rules: you can expend only one spell slot to cast a spell on each of your turns (cantrips and reactions on others' turns are fine).
  // A spell with its free use left (Magic Initiate, a species spell...) spends no slot (js/spellcast.js Spells.freeCast).
  const freeOf = s => !!(window.Spells && Spells.freeCast && Spells.freeCast(s));
  // a cantrip's dice at this character level (Fire Bolt 1d10 → 2d10 at level 5), as js/spellcast.js rolls them
  const cantripDice = t => { const L = charLevel(), k = 1 + (L >= 5) + (L >= 11) + (L >= 17); return String(t).replace(/^(\d*)d(\d+)/, (m, n, d) => `${(parseInt(n || '1')) * k}d${d}`); };
  const divineOf = s => !!(window.Spells && Spells.divine && Spells.divine(s));   // Divine Intervention's action already paid for this cast (js/spellcast.js)
  function slotWhy(s) {
    if (!S.combat.active || !spellLevelNum(s.level) || !myTurn() || freeOf(s)) return null;
    return B.turn().slotSpell ? 'You already cast a spell with a slot this turn (one per turn)' : null;
  }
  B.slotWhy = slotWhy;
  // A casting time of a minute or more: not in a fight (js/spellcast.js Spells.tooLong)
  const longWhy = s => { const w = window.Spells && Spells.tooLong ? Spells.tooLong(s) : ''; return w ? w[0].toUpperCase() + w.slice(1) : null; };
  wrap('rollSpellAttack', (o, a) => {
    const target = currentTarget(), before = target ? target.hp : null;
    const res = o(...a); B.last = { kind: 'spellAtk' }; resultFlash(target, before); render(); return res;
  });
  wrap('useFeature', (o, [id]) => {
    const t = trackerById(id); if (!t) return o(id);
    const run = () => {
      // The card was used when its own counter or switch moved, or when it paid with another card's uses (Path to the Grave and
      // Radiance of the Dawn take a Channel Divinity; a use bought back with another resource): that spends its action too.
      const paid = () => (S.trackers || []).reduce((a, x) => a + (parseInt(x.used) || 0), 0);
      const snap = `${t.used}|${t.isToggledOn}`, paid0 = paid(), was = S.combat.active;   // a surprise strike (js/initiative.js) starts the fight inside o(id): it was free
      const res = o(id);
      if (was && S.combat.active && (`${t.used}|${t.isToggledOn}` !== snap || paid() > paid0) && !(t.toggleEffects && !t.isToggledOn)) {
        spend(costOf(t));
        if (/^Action Surge/.test(t.name) && !(FXo() && FXo().costOf)) B.grant('action', 1);
      }
      render(); return res;
    };
    if (S.combat.active && !(t.toggleEffects && t.isToggledOn)) {
      const cost = costOf(t);
      const why = costWhy(cost); if (why) return refuse(`Can't use ${t.name}: ${why}`);
    }
    // Pools (Lay on Hands, Ki...) ask how many with an inline stepper instead of a browser prompt.
    if (t.max > 0 && (t.pool || t.max > 20) && !t.toggleEffects && t.source !== 'item' && !/^Font of Magic/.test(t.name)) {   // a magic item's charges: its own options say how many; Font of Magic: the slot level picked sets the cost
      const left = t.max - t.used; if (left <= 0) return o(id);
      const missing = (parseInt($('charMaxHP').value) || 0) - (parseInt($('charHP').value) || 0);
      askAmount(t.name, left, t.heals ? Math.max(1, Math.min(left, missing)) : 1).then(n => {
        if (!n) return;
        const p = window.prompt; window.prompt = () => String(n);
        try { run(); } finally { window.prompt = p; }
      });
      return;
    }
    return run();
  });
  function askAmount(name, max, def) {
    return new Promise(resolve => {
      openModal(name, `<p class="muted" style="margin-bottom:8px;">How many to spend? (${max} left)</p>
        <div class="bt-stepper"><button class="mini-btn" data-d="-1">−</button><input type="number" id="btAmt" min="1" max="${max}" value="${def}"><button class="mini-btn" data-d="1">+</button>
        <button class="primary" id="btAmtOk">Spend</button><button class="mini-btn ghost" id="btAmtNo">Cancel</button></div>`, () => resolve(0));
      const inp = $('btAmt'); inp.focus(); inp.select();
      document.querySelectorAll('.bt-stepper [data-d]').forEach(b => b.onclick = () => { inp.value = Math.max(1, Math.min(max, (parseInt(inp.value) || 0) + parseInt(b.dataset.d))); });
      const ok = () => { const n = Math.max(0, Math.min(max, parseInt(inp.value) || 0)); closeModal(); resolve(n); };
      $('btAmtOk').onclick = ok; $('btAmtNo').onclick = () => { closeModal(); resolve(0); };
      inp.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { closeModal(); resolve(0); } };
    });
  }
  B.askAmount = askAmount;

  // A new turn for a party member resets their economy (reactions come back at the start of their own turn).
  wrap('announceTurn', (o, a) => {
    const id = currentId();
    if (isMemberId(id)) turns()[id] = fresh();
    B.armed = null;
    const res = o(...a); bindTurn(); render(); return res;
  });
  wrap('startCombat', (o, a) => { P.battleTurns = {}; B.armed = null; S.leftFight = []; const r = o(...a); bindTurn(); render(); return r; });
  // Tells the rest of the app how a sheet fight ended (the engine's Adventure campaign can listen for it).
  function combatReport() {
    const left = (S.leftFight || []).filter(x => !S.enemies.some(e => e.id === x.id));
    return { round: S.combat.round, ...(P.campaignEncounter ? { encounter: P.campaignEncounter } : {}), enemies: [...S.enemies, ...left].map(e => ({ id: e.id, name: e.campaignName || e.name, slug: e.slug || null, hp: e.hp, maxHp: e.maxHp, dead: e.hp <= 0, fled: !!(e.gone || e.fled), surrendered: !!e.surrendered })),
      party: P.members.map(m => { const h = memberHP(m); return { id: m.id, name: memberName(m), hp: h.hp, maxHp: h.max }; }) };
  }
  B.combatReport = combatReport;
  wrap('endCombat', (o, a) => {
    if (S.combat.active) { try { const detail = combatReport(); document.dispatchEvent(new CustomEvent('solo:combatEnded', { detail })); if (window.SoloBridge && SoloBridge.sheetCombatEnded) SoloBridge.sheetCombatEnded(detail); } catch (e) { console.warn(e); } }
    S.leftFight = []; P.campaignEncounter = null;
    const r = o(...a); P.battleTurns = {}; B.armed = null; bindTurn(); render(); return r; });
  wrap('switchMember', (o, a) => { const r = o(...a); bindTurn(); render(); return r; });
  wrap('renderPlay', (o, a) => { const r = o(...a); render(); return r; });
  wrap('renderEnemies', (o, a) => { const r = o(...a); render(); return r; });
  wrap('enemyAttack', (o, a) => {
    const tid = a[2] || P.activeId;
    const before = memberById(tid) ? memberHP(memberById(tid)).hp : null;
    const r = o(...a);
    const txt = lastLog();
    if (/MISS/.test(txt)) floatOn(`[data-member="${tid}"]`, 'MISS', 'miss');
    else if (before !== null) { const now = memberHP(memberById(tid)).hp; if (now < before) floatOn(`[data-member="${tid}"]`, `−${before - now}`, /CRIT/i.test(txt) ? 'crit' : 'dmg'); }
    render(); return r;
  });

  // ---------- standard actions ----------
  const STANDARD = [
    { key: 'dash', name: 'Dash', icon: '💨', cost: 'action', text: 'Gain extra movement equal to your Speed this turn.' },
    { key: 'dodge', name: 'Dodge', icon: '🛡️', cost: 'action', text: 'Until your next turn, attacks against you have Disadvantage and you have Advantage on DEX saves.' },
    { key: 'disengage', name: 'Disengage', icon: '↩️', cost: 'action', text: "Your movement doesn't provoke Opportunity Attacks this turn." },
    { key: 'help', name: 'Help', icon: '🤝', cost: 'action', text: 'Give an ally Advantage on their next attack or check, or stabilize a dying ally.' },
    { key: 'hide', name: 'Hide', icon: '🫥', cost: 'action', text: 'Make a DC 15 Dexterity (Stealth) check. On a success you are hidden (Invisible) until you attack, cast a spell with a Verbal component or are found.' },
    { key: 'search', name: 'Search', icon: '🔎', cost: 'action', text: 'Make a Wisdom (Perception) check to spot something that is hard to see.' },
    { key: 'study', name: 'Study', icon: '📖', cost: 'action', text: 'Make an Intelligence (Investigation) check to recall or work something out.' },
    { key: 'influence', name: 'Influence', icon: '🗣️', cost: 'action', text: "Make a Charisma (Persuasion) check to change a creature's attitude. Roll Deception, Intimidation, Performance or Animal Handling from the sheet instead when that fits." },
    { key: 'utilize', name: 'Utilize', icon: '🧰', cost: 'action', text: 'Use a nonmagical object.' },
    { key: 'magic', name: 'Magic', icon: '✨', cost: 'action', text: 'Use a magic item or a feature that takes a Magic action. Spells spend their own action when you cast them.' },
    { key: 'ready', name: 'Ready', icon: '⏳', cost: 'action', text: 'Wait for a trigger you name, then act with your Reaction before your next turn. A readied spell holds its slot and your Concentration.' },
    { key: 'stand', name: 'Stand up', icon: '🧍', cost: 'move', text: 'Costs half your Speed.' }
  ];
  function standardWhy(a) {
    if (a.key === 'stand') {
      if (!isOn(S.conditions.prone)) return 'Not prone';
      const r = pcRestrictions(); if (r.blocked.standUp) return r.blocked.standUp;
      if (S.combat.active && moveBudget() - B.turn().move < Math.ceil(speedNow() / 2)) return 'Not enough movement left';
      return S.combat.active && !myTurn() ? 'Not your turn' : null;
    }
    if (a.cost === 'action' && HASTE_KEYS.includes(a.key) && S.combat.active && myTurn() && mainUsed() && hasteLeft()) return condWhy('action');
    return costWhy(a.cost) || condWhy(a.cost);
  }
  // Grapple and Shove (js/grapple.js): Unarmed Strike options, each one of the Attack action's attacks.
  B.unarmed = kind => {
    if (!window.Grapple) return;
    const t = currentTarget();
    const why = (S.combat.active ? attackWhy() : null) || pcAttackBlock(t ? t.id : null) || (t ? Grapple.why(kind, t) : 'Pick a target first');
    if (why) return refuse(`Can't ${kind}: ${why}`);
    if (Grapple.attempt(kind, t) !== false) { spendAttack(); B.last = null; }
    render();
  };
  B.standard = key => {
    const a = STANDARD.find(x => x.key === key); if (!a) return;
    let why = standardWhy(a);
    if (!why && key === 'hide' && window.Hide) { const can = Hide.canHide(P.activeId); if (!can.ok) why = can.why; }      // a foe with a clear view: nothing is spent
    if (why) return refuse(`Can't ${a.name}: ${why}`);
    const who = $('charName').value || 'You', t = B.turn();
    if (key === 'stand') { const half = Math.ceil(speedNow() / 2); standUp(); t.move += half; t.runFrom = t.move; render(); return; }   // runFrom: not a run-up at a foe (js/wildshape.js pounce)
    if (key === 'help') { helpCost = null; return helpPick(); }       // asks what the help is for, then spends the action (B.helpDo)
    if (S.combat.active && a.cost === 'action' && HASTE_KEYS.includes(key) && mainUsed() && hasteLeft()) { t.haste = true; logMsg(`⚡ ${who}: the Haste action.`); }
    else { if (S.combat.active && a.cost === 'action' && !t.action) t.mainHaste = HASTE_KEYS.includes(key); spend(a.cost); }
    if (key === 'dash') { t.dashes = (t.dashes || 0) + 1; logMsg(`💨 ${who} ${verbFor(who, 'Dashes')}: movement ${moveBudget()} ft this turn.`); }
    if (key === 'dodge') { t.dodging = true; logMsg(`🛡️ ${who} ${verbFor(who, 'takes')} the Dodge action: attacks against ${pron(who, 'you', 'them')} have Disadvantage until ${pron(who, 'your', 'their')} next turn.`); }
    if (key === 'disengage') logMsg(`↩️ ${who} ${verbFor(who, 'Disengages')}: no Opportunity Attacks this turn.`);
    if (key === 'hide') { if (window.Hide) Hide.attempt(); else { if (SKILLS.stealth) quickRoll(SKILLS.stealth, false, 'stealth'); else quickRoll('dex'); logMsg('🫥 Hide: DC 15 to become hidden.'); } }
    if (key === 'search') { logMsg(`🔎 ${who} ${verbFor(who, 'takes')} the Search action.`); quickRoll(SKILLS.perception || 'wis', false, 'perception'); }
    if (key === 'study') { logMsg(`📖 ${who} ${verbFor(who, 'takes')} the Study action.`); quickRoll(SKILLS.investigation || 'int', false, 'investigation'); }
    if (key === 'influence') { logMsg(`🗣️ ${who} ${verbFor(who, 'takes')} the Influence action.`); quickRoll(SKILLS.persuasion || 'cha', false, 'persuasion'); }
    if (key === 'utilize') logMsg(`🧰 ${who} ${verbFor(who, 'takes')} the Utilize action to use an object.`);
    if (key === 'magic') logMsg(`✨ ${who} ${verbFor(who, 'takes')} the Magic action.`);
    if (key === 'ready') logMsg(`⏳ ${who} ${verbFor(who, 'takes')} the Ready action: name the trigger and what ${pron(who, 'you', 'they')} will do. When it happens, it uses ${pron(who, 'your', 'their')} Reaction.`);
    if (has('renderPlay')) renderPlay();       // the classic action bar: its attacks are spent too
    render();
  };
  // ---------- the Help action (SRD 5.2.1 "Help") ----------
  // Assist an attack: an enemy within 5 ft is distracted; the next attack roll by one of your allies against it has
  // Advantage (js/utils.js d20Test reads the target effect; notBy keeps it from your own attacks). Assist a check: an ally
  // has Advantage on its next check with a skill you are proficient in (js/character.js quickRoll uses it up). Both end
  // at the start of your next turn (the wrap of startOfPlayerTurn below).
  const liveFoe = e => e && e.hp > 0 && !e.gone && !e.fled;
  // Tasha's Expert sidekick: Helpful takes Help as its Bonus Action (helpPick('free'): the feature spent it), and
  // Coordinated Strike lets that help distract a foe up to 30 ft away.
  let helpCost = null;
  const helpReach = () => (helpCost && window.FX && FX.profile && FX.profile().has('Coordinated Strike') ? 30 : 5);
  function helpFoe() {
    const t = currentTarget(); if (!t || !liveFoe(t)) return { why: 'Select an enemy first' };
    const r = helpReach();
    if (window.Range && Range.dist && Range.dist(t) > r) return { t, why: `${t.name} is not within ${r} feet` };
    return { t };
  }
  B.helpPick = cost => { helpCost = cost || null; return helpPick(); };
  function helpPick() {
    const f = helpFoe(), allies = P.members.filter(m => m.id !== P.activeId && memberHP(m).hp > 0);
    const skills = Object.keys(NAMES).filter(k => S.skills && S.skills[k]);
    const foeBtn = `<button class="primary" ${f.why ? 'disabled' : ''} onclick="Battle.helpDo('attack')">⚔️ Distract ${esc(f.t ? f.t.name : 'an enemy')}</button>
      <div class="muted tiny" style="margin:4px 0 10px">${esc(f.why ? f.why + '.' : `The next attack roll an ally makes against ${f.t.name} has Advantage (until the start of your next turn).`)}</div>`;
    const chkWhy = !allies.length ? 'No ally to help' : !skills.length ? 'You are not proficient in any skill' : '';
    const chk = `<div><select id="btHelpAlly" ${chkWhy ? 'disabled' : ''}>${allies.map(m => `<option value="${esc(String(m.id))}">${esc(memberName(m))}</option>`).join('')}</select>
      <select id="btHelpSkill" ${chkWhy ? 'disabled' : ''}>${skills.map(k => `<option value="${k}">${esc(NAMES[k])}</option>`).join('')}</select>
      <button class="primary" ${chkWhy ? 'disabled' : ''} onclick="Battle.helpDo('check')">🤝 Help with the check</button></div>
      <div class="muted tiny" style="margin-top:4px">${esc(chkWhy ? chkWhy + '.' : 'Their next check with that skill has Advantage (until the start of your next turn).')}</div>`;
    // First aid (SRD 5.2.1 Help: "Stabilize a dying creature"): a DC 10 Wisdom (Medicine) check, or a Healer's Kit use (no check)
    const dying = dyingAllies(), kit = healerKit();
    const aid = `<div style="margin-top:10px"><select id="btAidAlly" ${dying.length ? '' : 'disabled'}>${dying.map(m => `<option value="${esc(String(m.id))}">${esc(memberName(m))}</option>`).join('')}</select>
      <button class="primary" ${dying.length ? '' : 'disabled'} onclick="Battle.helpDo('aid')">🩹 First aid (Medicine DC 10)</button>
      <button class="primary" ${dying.length && kit ? '' : 'disabled'} onclick="Battle.helpDo('kit')">🩹 Healer's Kit</button></div>
      <div class="muted tiny" style="margin-top:4px">${esc(!dying.length ? 'No dying ally.' : `Stabilize a dying ally within 5 feet: they stop rolling death saves.${kit ? ` The Healer's Kit needs no check (${kitUses(kit)} uses left).` : " No Healer's Kit in your Inventory."}`)}</div>`;
    openModal('🤝 Help', `${foeBtn}${chk}${aid}<div style="margin-top:10px"><button class="mini-btn ghost" onclick="closeModal()">Cancel</button></div>`);
  }
  // shortcut: the 5-foot reach to the dying ally isn't checked (party members have no distance off the map); check it on the map
  const dyingAllies = () => P.members.filter(m => m.id !== P.activeId && memberHP(m).hp <= 0 && !memberDead(m) && ((memberData(m).deathSaves || {}).successes || 0) < 3);
  const healerKit = () => (S.inventory || []).find(i => /^healer[’']s kit$/i.test(String(i.name || '').trim()) && (i.qty || 0) > 0);
  const kitUses = k => (k.kitUses === undefined ? 10 : k.kitUses);    // a Healer's Kit has 10 uses (PHB 2024)
  B.helpDo = kind => {
    const a0 = STANDARD.find(x => x.key === 'help'), a = helpCost ? Object.assign({}, a0, { cost: helpCost }) : a0, why = helpCost ? '' : standardWhy(a0); if (why) { closeModal(); return refuse(`Can't Help: ${why}`); }
    const who = $('charName').value || 'You', me = P.activeId;
    if (kind === 'aid' || kind === 'kit') {
      const av = ($('btAidAlly') || {}).value, ally = dyingAllies().find(m => String(m.id) === String(av)), kit = kind === 'kit' ? healerKit() : null;
      if (!ally || (kind === 'kit' && !kit)) return;
      closeModal(); spend(kind === 'kit' ? 'action' : a.cost);   // a Healer's Kit is the Utilize action, also an action
      let ok = true;
      if (kit) {
        kit.kitUses = kitUses(kit) - 1;
        if (kit.kitUses <= 0) { kit.qty--; delete kit.kitUses; if (kit.qty <= 0) S.inventory = S.inventory.filter(i => i !== kit); }
        logMsg(`🩹 ${who} ${verbFor(who, 'uses')} a Healer's Kit on ${memberName(ally)}${S.inventory.includes(kit) ? ` (${kitUses(kit)} uses left)` : ' (the kit is used up)'}.`);
        if (typeof renderInventory === 'function') renderInventory();
      } else {
        logMsg(`🩹 ${who} ${verbFor(who, 'gives')} ${memberName(ally)} first aid.`);
        ok = quickRoll('wis', false, 'medicine', 10) >= 10;
      }
      const d = ally.data; d.deathSaves = Object.assign({ failures: 0 }, d.deathSaves, ok ? { successes: 3, failures: 0 } : {});   // Stable: both counts start over
      logMsg(ok ? `🛌 ${memberName(ally)} is **Stable** at 0 HP: no more death saves unless they take damage.` : `${memberName(ally)} is still dying.`);
      saveData(); render(); return;
    }
    if (kind === 'attack') {
      const f = helpFoe(); if (f.why) { closeModal(); return refuse(`Can't Help: ${f.why}`); }
      closeModal(); spend(a.cost);
      const list = f.t.effects || (f.t.effects = []), name = `Help (${who})`;
      f.t.effects = list.filter(x => x.name !== name).concat({ name, mods: { attackersAdv: true }, source: me, oneShot: true, notBy: me, help: true });
      logMsg(`🤝 ${who} ${verbFor(who, 'takes')} the Help action and ${verbFor(who, 'distracts')} ${f.t.name}: the next attack roll an ally makes against it has Advantage.`);
    } else {
      const av = ($('btHelpAlly') || {}).value, ally = P.members.find(m => String(m.id) === String(av) && m.id !== P.activeId), sk = ($('btHelpSkill') || {}).value;
      if (!ally || !NAMES[sk] || !(S.skills && S.skills[sk])) return;
      closeModal(); spend(a.cost);
      const d = ally.data, name = `Help (${who})`;
      d.effects = (d.effects || []).filter(x => x.name !== name).concat({ name, mods: {}, source: me, help: true, helpSkill: sk });
      logMsg(`🤝 ${who} ${verbFor(who, 'takes')} the Help action: ${memberName(ally)} has Advantage on their next ${NAMES[sk]} check.`);
      saveData();
    }
    render();
  };
  // Help ends at the start of the helper's next turn (on foes: their one-shot marks already go then, in js/spellcast.js)
  wrap('startOfPlayerTurn', (o, a) => {
    const me = P.activeId;
    P.members.forEach(m => { if (m.id !== me && m.data && m.data.effects) m.data.effects = m.data.effects.filter(x => !(x.help && x.source === me)); });
    return o(...a);
  });
  wrap('endCombat', (o, a) => {
    const r = o(...a);
    S.effects = (S.effects || []).filter(x => !x.help);
    P.members.forEach(m => { if (m.id !== P.activeId && m.data && m.data.effects) m.data.effects = m.data.effects.filter(x => !x.help); });
    return r;
  });
  B.move = ft => {
    if (!S.combat.active) return;
    if (!myTurn()) return refuse('Not your turn');
    const t = B.turn(), left = moveBudget() - t.move;
    if (left <= 0) return refuse(speedNow() ? 'No movement left' : 'Speed is 0');
    const n = ft === 'all' ? left : Math.min(left, ft);
    t.move += n; t.runFrom = t.move;
    if (window.Range && Range.backOff) Range.backOff(n);
    render();
  };

  // ---------- odds ----------
  // Dice range of an expression like "1d8+3" or "2d6 + 1d4 + 2".
  function diceRange(expr, extra = 0) {
    let min = extra, max = extra;
    String(expr || '').replace(/(\d*)d(\d+)|([+-])\s*(\d+)(?!\s*d)/gi, (m, n, s, sign, k) => {
      if (s) { const c = parseInt(n || '1'); min += c; max += c * parseInt(s); }
      else if (k) { const v = parseInt(k) * (sign === '-' ? -1 : 1); min += v; max += v; }
      return m;
    });
    return { min: Math.max(min, 0), max: Math.max(max, 0) };
  }
  function weaponPreview(w, target) {
    const fx = FXo();
    if (fx && fx.attackPreview) { try { const p = fx.attackPreview(w, target); if (p) return p; } catch (e) {} }
    const dmgB = getActiveBuffs().filter(b => b.type === 'dmgBonus' && b.target === `weapon_${w.ability}`).reduce((s, b) => s + scaleValue(b.value ?? b.formula), 0);
    const mod = abilMod(w.ability) + dmgB;
    const r = diceRange(w.dmgDice, mod);
    return { toHit: weaponToHit(w), dmg: `${w.dmgDice}${mod ? fmtMod(mod) : ''} ${w.dmgType || ''}`.trim(), min: Math.max(1, r.min), max: r.max, critRange: 20, notes: [] };
  }
  function attackMods(ability, target, ranged, reasonsKey, more) {
    const reasons = advSources(reasonsKey).concat(more || []);
    if (rollMode === 'adv') reasons.push('manual override');
    const actor = { id: P.activeId, conditions: rulesConds(S.conditions), exhaustion: parseInt(S.exhaustion) || 0, effects: effectsForRules(S.effects), ...(window.Light ? Light.of(P.activeId) : {}) };
    const tgt = target ? { id: target.id, conditions: rulesConds(target.conditions), effects: effectsForRules(target.effects || []), speed: foeRulesSpeed(target), ...(window.Light ? Light.of(target) : {}) } : null;   // speed: a Dodge gives nothing at Speed 0
    return SRDEngine.rules.d20Modifiers('attack', actor, { ability, target: tgt, ranged, within5: !ranged, ...(window.Range ? Range.pcCtx(target, ranged, B.armed) : {}), reasons, dis: rollMode === 'dis' ? 'manual override' : false });
  }
  // Chance that d20 + toHit - penalty >= ac (natural 1 misses, critRange+ hits), with advantage/disadvantage.
  function hitChance(toHit, ac, mode, penalty = 0, critRange = 20) {
    let hits = 0;
    for (let r = 1; r <= 20; r++) if (r !== 1 && (r >= critRange || r + toHit - penalty >= ac)) hits++;
    const p = hits / 20;
    return mode === 'adv' ? 1 - (1 - p) ** 2 : mode === 'dis' ? p * p : p;
  }
  B.hitChance = hitChance; B.diceRange = diceRange; B.oddsFor = t => oddsFor(t);
  const pct = p => `${Math.round(p * 100)}%`;
  function oddsFor(target) {
    const a = B.armed; if (!a || !target) return null;
    let toHit, dmg = '', min, max, crit = 20, ability, ranged, key, notes = [];
    if (a.kind === 'weapon') {
      const w = S.weapons.find(x => x.id === a.id); if (!w) return null;
      const p = weaponPreview(w, target); toHit = p.toHit; dmg = p.dmg; min = p.min; max = p.max; crit = p.critRange || 20; notes = p.notes || [];
      ability = w.ability; ranged = w.range === 'ranged'; key = `attack_${w.ability}`;
    } else if (a.kind === 'spellAtk') {
      ability = $('spellAbility').value; if (!ability) return null;
      toHit = profBonus() + abilMod(ability) + spellAtkBonus(); ranged = true; key = 'attack_spell';
    } else return null;
    // an ally in a stat block: the Advantage in its attack's own line (js/wildshape.js attackAdv), as the roll gets it
    const la = a.kind === 'weapon' && window.WildShape && WildShape.attackAdv ? WildShape.attackAdv(S.weapons.find(x => x.id === a.id), target) : '';
    const m = attackMods(ability, target, ranged, key, la);
    const ac = parseInt(target.ac) || 10;
    const chance = m.autoFail ? 0 : hitChance(toHit, ac, m.mode, m.penalty || 0, crit);
    return { toHit, ac, chance, mode: m.mode, adv: m.adv || [], dis: m.dis || [], penalty: m.penalty || 0, dmg, min, max, notes, autoCrit: m.autoCrit, cover: m.cover || null };
  }
  function oddsBadge(o) {
    const cls = o.mode === 'adv' ? 'adv' : o.mode === 'dis' ? 'dis' : '';
    const arrow = o.mode === 'adv' ? `▲ ${esc(o.adv.join(', '))}` : o.mode === 'dis' ? `▼ ${esc(o.dis.join(', '))}` : '';
    const dice = o.mode === 'adv' || o.mode === 'dis' ? '2d20' : '1d20';
    return `<div class="bt-odds ${cls}"><div class="bt-odds-pct">${pct(o.chance)}</div>
      <div class="bt-odds-math">${dice} ${fmtMod(o.toHit).replace(/^([+-])/, '$1 ')}${o.penalty ? ` − ${o.penalty}` : ''} vs AC ${o.ac}</div>
      ${o.dmg ? `<div class="bt-odds-dmg">${esc(o.dmg)}${o.max ? ` (${o.min}–${o.max})` : ''}</div>` : ''}
      ${arrow ? `<div class="bt-odds-why">${arrow}</div>` : ''}${o.cover ? `<div class="bt-odds-why">🧱 ${o.cover === 'half' ? 'Half cover (−2)' : 'Three-quarters cover (−5)'}</div>` : ''}${o.autoCrit ? '<div class="bt-odds-why">Hit is a critical</div>' : ''}
      ${o.notes && o.notes.length ? `<div class="bt-odds-why">${esc(o.notes.join(' · '))}</div>` : ''}</div>`;
  }
  // A monster's attack against a party member. hitText: its bonus on a button, or that it needs no roll (a Marut's Unerring Slam).
  const sureHit = (e, a) => !!(window.Monsters && Monsters.autoHit && Monsters.autoHit(e, a)), hitText = (e, a) => (sureHit(e, a) ? 'auto-hit' : `+${a.toHit}`);
  function enemyOdds(e, a, m) {
    const d = memberData(m);
    const ranged = a.kind === 'ranged';          // "melee_or_ranged" is melee within reach and thrown beyond it: Range.foeCtx decides
    const mx = window.Monsters && Monsters.attackMods ? Monsters.attackMods(e, a, m.id) : { adv: [], dis: [] };   // Pack Tactics, sunlight...
    const mods = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: rulesConds(e.conditions || {}), effects: effectsForRules(e.effects || []), ...(window.Light ? Light.of(e) : {}) },
      { target: { id: m.id, conditions: rulesConds(d.conditions || {}), effects: effectsForRules(m.id === P.activeId ? S.effects : d.effects || []), ...(window.Light ? Light.of(m.id) : {}) }, ranged, within5: !ranged, ...(window.Range ? Range.foeCtx(e, a, m.id) : {}), reasons: mx.adv, dis: mx.dis.length ? mx.dis.join(', ') : false });
    if (sureHit(e, a)) return { chance: 1, mode: 'normal' };      // "automatic hit": no attack roll (js/combat.js)
    return { chance: hitChance(parseInt(a.toHit) || 0, parseInt(d.ac) || 10, mods.mode, mods.penalty || 0), mode: mods.mode };
  }
  B.enemyOdds = enemyOdds;      // the AI weighs its attacks against its spells with it (js/monsters.js)

  // ---------- arming and targeting ----------
  function validTarget(e) {
    if (!e || e.hp <= 0) return "Already down";
    if (e.gone || e.fled) return 'Left the fight';
    const rw = B.armed && window.Range ? Range.armedWhy(B.armed, e) : null; if (rw) return rw;   // range and reach (js/range.js)
    return pcAttackBlock(e.id) || null;
  }
  B.arm = (kind, id) => {
    if (kind === 'weapon') { const why = attackWhy() || pcAttackBlock(null); if (why) return refuse(why); }
    if (kind === 'spellAtk' && !$('spellAbility').value) return refuse('Pick a spellcasting ability on the Spells page (🧝 Character tab) first');
    if (B.armed && B.armed.kind === kind && B.armed.id === id) {          // same key twice: repeat on the last target
      const t = currentTarget(); if (t && !validTarget(t)) return B.fire(t.id);
    }
    B.armed = { kind, id };
    const alive = S.enemies.filter(e => !validTarget(e));
    if (alive.length === 1 && S.enemies.filter(e => e.hp > 0).length === 1) { /* one foe: still let the player look at the odds first */ }
    render();
  };
  B.disarm = () => { if (B.armed || foeArmed()) { B.armed = null; B.foeArmed = null; render(); } };

  // ---------- spells: pick targets, then cast ----------
  const SPo = () => window.Spells || null;
  function spellTargetWhy(a, id) {
    if (isMemberId(id)) {
      if (a.who !== 'allies' && !a.any) return 'This spell targets enemies';
      const m = memberById(id); if (!m) return 'Not in the party';
      const s0 = S.spells.find(x => x.id === a.id), sp0 = SPo(), fx0 = s0 && sp0 && window.SpellFX ? SpellFX.of(sp0.info(s0)) : null;
      if (memberDead(m) && !(fx0 && fx0.dead)) return 'Dead';                        // Revivify is for the dead (js/spellfx.js)
      const far = s0 && window.Range && Range.allyWhy ? Range.allyWhy(s0, id) : null; if (far) return far;      // on the grid map: reach and walls
      return window.Light ? Light.spellWhy(a, id) : null;
    }
    if (a.who !== 'foes') return 'This spell targets your party';
    const e = S.enemies.find(x => String(x.id) === String(id));
    if (!e || e.hp <= 0) return 'Already down';
    if (e.gone || e.fled) return 'Left the fight';
    const rw = window.Range ? Range.armedWhy(a, e) : null; if (rw) return rw;
    const lw = window.Light ? Light.spellWhy(a, e.id) : null; if (lw) return lw;
    const kw = kindWhy(a, e); if (kw) return kw;
    return a.attack ? pcAttackBlock(e.id) || null : null;
  }
  // "Choose a Humanoid", "One Beast you can see": the spell takes only that kind of creature (a foe with no stat block passes)
  function kindWhy(a, e) {
    const s0 = S.spells.find(x => x.id === a.id), inf = s0 && SPo() ? SPo().info(s0) : null;
    const k = inf && /^(?:Choose|Target|One) (?:an? )?(Humanoid|Beast)\b/.exec(String(inf.text || '')); if (!k) return null;
    const type = String(((window.Monsters && Monsters.def ? Monsters.def(e) : null) || {}).type || '');
    return type && !new RegExp(`\\b${k[1]}\\b`, 'i').test(type) ? `${inf.name} takes only a ${k[1]} (${e.name}: ${type})` : null;
  }
  B.spellTargetWhy = spellTargetWhy;
  // Spells you keep using on later turns while you concentrate (a Bonus Action each time).
  const REPEAT_SPELLS = ['Spiritual Weapon', 'Flaming Sphere', 'Moonbeam', 'Call Lightning', 'Witch Bolt'];
  B.repeatSpell = () => {
    const c = S.concentration; if (!c) return;
    const s = S.spells.find(x => x.name === c.spell); if (!s) return;
    B.castUI(s.id, { repeat: true });
  };
  B.endConc = () => { if (S.concentration && window.Spells && Spells.endConcentration) Spells.endConcentration('ended on purpose'); render(); };
  B.castUI = (id, ro = {}) => {
    const s = S.spells.find(x => x.id === id); if (!s) return;
    const sp = SPo(); if (!sp) return castSpell(id);
    if (S.combat.active) {
      const cost = ro.repeat ? ((spellData(s) || {}).repeat || 'bonus') : (window.Ready && Ready.releasing === id ? 'reaction' : divineOf(s) ? 'free' : costOf(s, 'spell'));
      const why = (ro.repeat ? null : longWhy(s)) || costWhy(cost) || condWhy(cost) || (ro.repeat ? null : slotWhy(s)); if (why) return refuse(`Can't ${ro.repeat ? 'use' : 'cast'} ${s.name}: ${why}`);
    }
    const i = sp.info(s), who = sp.targetKind(i);
    if (who === 'none' || who === 'self') { B.armed = null; return castSpell(id, ro.repeat ? { repeat: true } : undefined); }
    const lvl = i.level || 0, slot = lvl ? slotFor(s) : 0;
    if (lvl && slot < 0) return refuse(`No level ${lvl}+ slot left for ${s.name}`);
    // Rays, darts and beams (Scorching Ray, Magic Missile, Eldritch Blast): one pick each, the same foe as often as you like
    const beams = i.cantripBeams ? 1 + (charLevel() >= 5) + (charLevel() >= 11) + (charLevel() >= 17) : 0;
    const max = beams || Math.max(1, sp.maxTargets(i, slot || lvl));
    const shot = i.darts ? 'dart' : i.rays ? 'ray' : beams > 1 ? 'beam' : '';
    if (B.armed && B.armed.kind === 'spell' && B.armed.id === id) {        // same key twice: cast at the current target
      if (B.armed.picked.length) return B.castPicked();
      const t = who === 'foes' ? currentTarget() : null;
      if (t && !spellTargetWhy(B.armed, t.id)) { B.armed.picked = [t.id]; return B.castPicked(); }
    }
    B.armed = { kind: 'spell', id, who, max: ro.repeat ? 1 : max, picked: [], attack: !!i.attack, darts: !!shot && !ro.repeat, shot, name: s.name, repeat: !!ro.repeat, any: who === 'foes' && !!(i.anyone || (i.effect && i.effect.anyone)) };   // any (Bane, Compulsion...: "creatures of your choice"): foes by default, a party member can be clicked too
    // One possible target: nothing to choose.
    const pool = who === 'allies' ? P.members.filter(m => !spellTargetWhy(B.armed, m.id)).map(m => m.id) : S.enemies.filter(e => !spellTargetWhy(B.armed, e.id)).map(e => e.id);
    if (pool.length === 1 && max >= 1 && !(who === 'foes' && S.combat.active === false)) { /* still show the odds first */ }
    render();
  };
  B.pick = id => {
    const a = B.armed; if (!a || a.kind !== 'spell') return;
    const why = spellTargetWhy(a, id);
    const name = isMemberId(id) ? memberName(memberById(id) || {}) : (S.enemies.find(x => String(x.id) === String(id)) || {}).name;
    if (why) return refuse(`Can't target ${name || 'that'} with ${a.name}: ${why}`);
    const key = isMemberId(id) ? id : (S.enemies.find(x => String(x.id) === String(id)) || {}).id;
    const at = a.picked.indexOf(key);
    if (at >= 0 && !a.darts) a.picked.splice(at, 1);
    else if (a.picked.length < a.max) a.picked.push(key);
    if (!isMemberId(key)) S.targetId = key;
    if (a.max === 1 && a.picked.length === 1) return B.castPicked();
    if (a.picked.length >= a.max && !a.darts) return B.castPicked();
    // Bless on a party smaller than its target count: once everyone who can be picked is, cast
    if (a.who === 'allies' && !a.darts) { const pool = P.members.filter(m => !spellTargetWhy(a, m.id)).length; if (pool && a.picked.length >= pool) return B.castPicked(); }
    render();
  };
  // A ray, dart or beam taken back off a foe (the ✓×N badge on its card)
  B.unpick = id => {
    const a = B.armed; if (!a || a.kind !== 'spell') return;
    const at = a.picked.map(String).lastIndexOf(String(id)); if (at >= 0) a.picked.splice(at, 1);
    render();
  };
  // Out of combat (Spells page or classic screen): ally spells such as Bless, Prayer of Healing or Aid
  // ask who gets them when there is more than one party member.
  B.allyPicker = (id, opts = {}) => {
    const s = S.spells.find(x => x.id === id); const sp = SPo(); if (!s || !sp) return false;
    const i = sp.info(s); if (sp.targetKind(i) !== 'allies') return false;
    const lvl = i.level || 0; const max = Math.max(1, sp.maxTargets(i, opts.slot || slotFor(s) || lvl));
    const fx = window.SpellFX && SpellFX.of(i);                      // Revivify is for the dead
    const pool = P.members.filter(m => (fx && fx.dead) || !memberDead(m));
    if (pool.length <= 1) return false;
    openModal(`✨ ${s.name}: who gets it?`, `<p class="muted">Pick up to ${max}.</p>
      ${pool.map((m, n) => `<label style="display:block;margin:4px 0"><input type="checkbox" class="ally-pick" value="${m.id}" ${n < max ? 'checked' : ''}> ${esc(memberName(m))} <span class="muted">${memberHP(m).hp}/${memberHP(m).max} HP</span></label>`).join('')}
      <div id="allyPickWhy" class="muted"></div><button class="primary" id="allyPickGo" style="width:100%;margin-top:8px">Cast ${esc(s.name)}</button>`);
    const boxes = () => [...document.querySelectorAll('#modalContent .ally-pick')];
    boxes().forEach(b => b.onchange = () => { if (boxes().filter(x => x.checked).length > max) { b.checked = false; $('allyPickWhy').textContent = `${s.name} takes at most ${max}.`; } });
    $('allyPickGo').onclick = () => { const ids = boxes().filter(x => x.checked).map(x => x.value); if (!ids.length) { $('allyPickWhy').textContent = 'Pick at least one.'; return; } closeModal(); window.castSpell(id, { ...opts, targets: ids, picked: true }); render(); };
    return true;
  };
  wrap('castSpell', (o, a) => {
    const [id, opts] = a;
    if (!S.combat.active && !(opts && (opts.targets || opts.repeat || opts.picked)) && B.allyPicker(id, opts || {})) return true;
    return o(...a);
  });
  B.castPicked = () => {
    const a = B.armed; if (!a || a.kind !== 'spell') return;
    if (!a.picked.length) return refuse(`Pick a target for ${a.name} first`);
    B.armed = null;
    castSpell(a.id, { targets: a.picked.slice(), ...(a.repeat ? { repeat: true } : {}) });
    render();
  };
  function spellBadge(p) {
    if (!p) return '';
    const rng = p.max ? ` (${p.min}–${p.max})` : '';
    if (p.kind === 'heal') return `<div class="bt-odds heal"><div class="bt-odds-pct">💚 ${esc(p.text)}</div>${p.max ? `<div class="bt-odds-math">${p.min}–${p.max} HP</div>` : ''}</div>`;
    if (p.kind === 'effect') return `<div class="bt-odds"><div class="bt-odds-math">🌟 ${esc(p.text)}</div></div>`;
    if (p.kind === 'save') return `<div class="bt-odds"><div class="bt-odds-pct">${pct(p.fail)}</div>
      <div class="bt-odds-math">${p.save.toUpperCase()} save: 1d20 ${fmtMod(p.sb || 0).replace(/^([+-])/, '$1 ')} vs DC ${p.dc}${p.why ? ` · ${esc(p.why)}` : ''}</div>
      ${p.dmg ? `<div class="bt-odds-dmg">${esc(p.dmg)}${rng}${p.half ? ' · half on a save' : ''}</div>` : ''}${p.condition ? `<div class="bt-odds-why">Fail: ${esc(cap(p.condition))}</div>` : ''}</div>`;
    if (p.kind === 'auto') return `<div class="bt-odds"><div class="bt-odds-pct">Hits</div>${p.dmg ? `<div class="bt-odds-dmg">${esc(p.dmg)}${rng}</div>` : ''}</div>`;
    return '';
  }
  function spellOdds(e) {
    const a = B.armed; const sp = SPo(); if (!a || a.kind !== 'spell' || !sp) return '';
    const s = S.spells.find(x => x.id === a.id); if (!s) return '';
    let p = null; try { p = sp.preview(s, e.id); } catch (x) { return ''; }
    if (p && p.kind === 'attack') {
      const m = attackMods($('spellAbility').value || 'int', e, p.ranged, 'attack_spell');
      const ac = parseInt(e.ac) || 10;
      return oddsBadge({ toHit: p.toHit, ac, chance: m.autoFail ? 0 : hitChance(p.toHit, ac, m.mode, m.penalty || 0, 20), mode: m.mode, adv: m.adv || [], dis: m.dis || [], penalty: m.penalty || 0, dmg: p.dmg, min: p.min, max: p.max, notes: [], autoCrit: m.autoCrit, cover: m.cover || null });
    }
    return spellBadge(p);
  }
  function memberSpellBadge(m) {
    const a = B.armed; const sp = SPo(); if (!a || a.kind !== 'spell' || (a.who !== 'allies' && !a.any) || !sp) return '';
    const s = S.spells.find(x => x.id === a.id); if (!s) return '';
    try {
      if (a.who === 'allies') return spellBadge(sp.preview(s, m.id));
      // a harmful spell on a party member (Bane): the save it calls for and what a failure does.
      // shortcut: no chance and no damage amount, a member's save bonus is only known with their sheet on screen; add them if members get a save bonus that can be read from their data.
      const i = sp.info(s), fail = [i.effect && sp.effectText(i.effect), i.condition && cap(i.condition), i.damage && i.damage.length && 'damage'].filter(Boolean).join(', ');
      return i.save ? `<div class="bt-odds"><div class="bt-odds-math">${i.save.toUpperCase()} save vs DC ${spellDC()}</div>${fail ? `<div class="bt-odds-why">Fail: ${esc(fail)}</div>` : ''}</div>` : '';
    } catch (x) { return ''; }
  }
  // Spell effects (Bless, Bane, Shield of Faith...) on a card, plus who is concentrating.
  function effectChips(list, concName, owner) {
    const sp = SPo();
    const chips = (list || []).map(x => `<span class="chip ${x.mods && (String(x.mods.attackBonusDice || x.mods.saveBonusDice || '').startsWith('-') || x.mods.attackersAdv || x.hold) ? 'chip-bad' : 'chip-good'}" title="${esc(sp && sp.effectText ? sp.effectText({ mods: x.mods || {} }) : x.name)}${x.rounds ? ` · ${x.rounds} round${x.rounds > 1 ? 's' : ''} left` : x.conc ? ' · concentration' : ''}">🌟 ${esc(x.name)}${x.mods && (x.mods.silenced || x.mods.zone) && owner !== undefined && window.SpellFX ? ` <a class="bt-leave" style="cursor:pointer" title="It left the area: take the effect off" onclick="SpellFX.leave('${String(owner).replace(/[^\w:-]/g, '')}')">✕</a>` : ''}</span>`).join('');
    const conc = concName ? `<span class="chip chip-conc" title="Concentrating. Taking damage calls for a CON save.">🧠 ${esc(concName)}${owner !== undefined && String(owner) === String(P.activeId) ? ` <a class="bt-leave" style="cursor:pointer" role="button" tabindex="0" title="End ${esc(concName)} now (no action needed)" aria-label="End ${esc(concName)}" onclick="Battle.endConc()">✕</a>` : ''}</span>` : '';
    return chips || conc ? `<div class="chips bt-effects">${chips}${conc}</div>` : '';
  }
  B.fire = id => {
    const e = S.enemies.find(x => String(x.id) === String(id));
    if (B.armed && B.armed.kind === 'spell') return B.pick(id);
    if (!B.armed) { if (e) { S.targetId = e.id; saveData(); } render(); return; }
    const why = validTarget(e);
    if (why) {
      // Out of range with movement left: the first click says so, a second click on the same foe walks as far as the movement goes.
      const part = e && window.Range && Range.partialFt ? Range.partialFt(B.armed, e) : 0;
      const key = part ? `${B.armed.kind}:${B.armed.id}:${e.id}:${S.combat.round}:${S.combat.turn}` : null;
      if (part && B.partialOffer === key) { B.partialOffer = null; S.targetId = e.id; Range.approachArmed(B.armed, e); saveData(); render(); return; }
      B.partialOffer = key;
      return refuse(`Can't target ${e ? e.name : 'that'}: ${why}${part ? `. Click ${e.name} again to move ${part} ft toward it (then Dash, or attack next turn)` : ''}`);
    }
    B.partialOffer = null;
    S.targetId = e.id;
    const a = B.armed; B.armed = null;
    if (a.kind === 'weapon') {
      rollAttack(a.id);
      if (B.turn().attacks > 0 && S.combat.active && myTurn() && S.enemies.some(x => !validTarget(x))) B.armed = a;   // Extra Attack: stay armed
    } else if (a.kind === 'spellAtk') rollSpellAttack();
    render();
  };
  B.cycleTarget = dir => {
    const list = S.enemies.filter(e => !validTarget(e)); if (!list.length) return;
    const i = list.findIndex(e => e.id === S.targetId);
    S.targetId = list[(i + dir + list.length) % list.length].id; render();
  };

  // ---------- results on the cards ----------
  function floatOn(sel, text, cls) {
    requestAnimationFrame(() => {
      const card = document.querySelector(`#battle ${sel}`); if (!card) return;
      const f = document.createElement('div'); f.className = `bt-float ${cls}`; f.textContent = text;
      card.appendChild(f); setTimeout(() => f.remove(), 1200);
    });
  }
  function resultFlash(target, before) {
    if (!target) return;
    const txt = lastLog();
    const sel = `[data-enemy="${target.id}"]`;
    if (/MISS/.test(txt)) floatOn(sel, 'MISS', 'miss');
    else if (before !== null && target.hp < before) floatOn(sel, `${/CRITICAL/.test(txt) ? 'CRIT ' : ''}−${before - target.hp}`, /CRITICAL/.test(txt) ? 'crit' : 'dmg');
    else if (/HIT/.test(txt)) floatOn(sel, 'HIT', 'dmg');
  }

  // ---------- portraits ----------
  const COND_GLYPH = { blinded: '🙈', charmed: '💞', deafened: '🔇', frightened: '😱', grappled: '🤼', incapacitated: '💫', invisible: '👻', paralyzed: '⚡', petrified: '🗿', poisoned: '🤢', prone: '🛌', restrained: '⛓️', stunned: '💫', unconscious: '💤' };
  const condText = k => (SRDEngine.rules.CONDITIONS || {})[k] || cap(k);
  function condGlyphs(conds, exh) {
    const g = activeConds(conds).map(k => { const c = conds[k]; const rd = c && typeof c === 'object' && c.rounds ? ` (${c.rounds} rd)` : '';
      const n = k === 'attached' && c && typeof c === 'object' && c.more ? 1 + c.more.length : 1, x = n > 1 ? ` ×${n}` : '';      // several creatures attached (a stirge swarm)
      return `<span class="bt-cg" title="${esc(cap(k) + x + rd + ': ' + condText(k))}"><span aria-hidden="true">${COND_GLYPH[k] || '❗'}${n > 1 ? n : ''}</span><span class="sr-only">${esc(cap(k) + x + rd)}</span></span>`; });
    if (exh) g.push(`<span class="bt-cg" title="Exhaustion ${exh}: ${esc(condText('exhaustion'))}"><span aria-hidden="true">😩${exh}</span><span class="sr-only">Exhaustion ${exh}</span></span>`);
    return g.join('');
  }
  const MON_EMOJI = [[/dragon|wyrm|drake/i, '🐉'], [/skeleton|zombie|ghoul|ghost|wight|lich|mummy|vampire|specter|wraith/i, '💀'], [/wolf|dog|hound|jackal/i, '🐺'], [/bear/i, '🐻'],
    [/spider/i, '🕷️'], [/rat\b|rats/i, '🐀'], [/snake|serpent|viper/i, '🐍'], [/bat\b|bats/i, '🦇'], [/giant|ogre|troll|ettin/i, '🗿'], [/goblin|hobgoblin|bugbear|kobold/i, '👺'],
    [/orc/i, '👹'], [/elemental|fire/i, '🔥'], [/bandit|thug|guard|knight|cultist|priest|mage|noble|soldier|scout|veteran|spy|assassin/i, '🧑‍🎤'], [/demon|devil|imp/i, '😈'], [/slime|ooze|pudding|jelly/i, '🟢'], [/bird|hawk|eagle|owl/i, '🦅']];
  function enemyFace(e) { for (const [re, em] of MON_EMOJI) if (re.test(`${e.name} ${e.monster || ''}`)) return em; return '👹'; }
  function memberFace(m) {
    const p = (P.portraits || {})[m.id];
    if (p && /^data:image\//.test(p)) return `<img src="${esc(p)}" alt="">`;
    if (p) return esc(p);
    return esc(initialsOf(memberName(m)) || '?');
  }
  B.memberFace = memberFace; B.enemyFace = enemyFace;   // the map's tokens use the same faces (js/map.js)
  B.pickPortrait = id => {
    const em = ['🧙', '🧝', '🧔', '👩‍🦰', '🧑‍🦱', '🛡️', '🗡️', '🏹', '🔮', '🐉', '🦊', '🐺', '🦉', '⚔️', '🌙', '🔥'];
    openModal('Portrait', `<p class="muted" style="margin-bottom:8px;">Pick an emoji or upload a picture (it stays in this browser).</p>
      <div class="bt-emoji">${em.map(x => `<button class="mini-btn" data-em="${x}">${x}</button>`).join('')}</div>
      <div class="inline-group" style="margin-top:10px;"><input type="file" id="btPortraitFile" accept="image/*"><button class="mini-btn ghost" data-em="">Initials</button></div>`);
    const set = v => { P.portraits = P.portraits || {}; if (v) P.portraits[id] = v; else delete P.portraits[id]; closeModal(); saveData(); render(); };
    document.querySelectorAll('.bt-emoji [data-em], #modalContent [data-em]').forEach(b => b.onclick = () => set(b.dataset.em));
    $('btPortraitFile').onchange = ev => {
      const f = ev.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 96; const s = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 96, 96); set(c.toDataURL('image/jpeg', 0.85)); }; img.src = r.result; };
      r.readAsDataURL(f);
    };
  };

  const playerView = () => document.body.classList.contains('dm-player-view');
  function healthWord(hp, max) { if (hp <= 0) return 'Down'; const p = hp / (max || 1); return p >= 1 ? 'Unhurt' : p > 0.5 ? 'Hurt' : p > 0.25 ? 'Bloodied' : 'Near death'; }
  function sliver(hp, max) { const p = max ? Math.max(0, Math.min(100, Math.round(100 * hp / max))) : 0; return `<div class="bt-sliver ${p > 50 ? 'ok' : p > 25 ? 'warn' : 'bad'}"><i style="width:${p}%"></i></div>`; }

  // ---------- render ----------
  let queued = false;
  function render() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { draw(); } catch (e) { console.error('Battle view:', e); } }); }
  B.render = render;

  function ensureRoot() {
    let root = $('battle');
    if (!root) {
      root = document.createElement('div'); root.id = 'battle';
      const tab = $('tab-play'); if (!tab) return null;
      tab.appendChild(root);
      root.addEventListener('mouseover', ev => { const b = ev.target.closest('[data-cost]'); setPulse(b ? b.dataset.cost : null, b ? b.dataset.slot : null); });
      root.addEventListener('mouseout', ev => { if (!ev.relatedTarget || !root.contains(ev.relatedTarget) || !ev.relatedTarget.closest('[data-cost]')) setPulse(null); });
      root.addEventListener('contextmenu', ev => { if (B.armed || foeArmed()) { ev.preventDefault(); B.disarm(); } });
    }
    return root;
  }
  function setPulse(cost, slot) {
    document.querySelectorAll('#battle .bt-mark').forEach(m => m.classList.toggle('pulse', !!cost && m.dataset.mark === (cost === 'attack' ? 'action' : cost)));
    document.querySelectorAll('#battle .bt-slotgrp').forEach(g => g.classList.toggle('pulse', !!slot && parseInt(g.dataset.lvl) >= parseInt(slot) && g.dataset.first === '1'));
  }

  let logHome = null;
  function placeLog(on) {
    const log = $('log'); if (!log) return;
    if (!logHome) logHome = { parent: log.parentNode, next: log.nextSibling };
    const drawer = $('btLogSlot');
    if (on && drawer && log.parentNode !== drawer) { drawer.appendChild(log); log.scrollTop = log.scrollHeight; }
    if (!on && log.parentNode !== logHome.parent) { logHome.parent.insertBefore(log, logHome.next && logHome.next.parentNode === logHome.parent ? logHome.next : null); }
  }

  function skeleton(root) {
    if (root.dataset.built) return;
    root.dataset.built = '1';
    // Product Definition, Combat screen: turn order over party + grid, the log down the right with a write box, the bar across the bottom
    root.innerHTML = `<div class="bt-top" id="btTop"></div>
      <div class="bt-mid"><aside class="bt-party" id="btParty"><div id="btPcs" class="bt-rail-part"></div><div id="btFoes" class="bt-rail-part"></div></aside><section class="bt-stage" id="btStage"><div id="btMapSlot"></div><div class="bt-stage-body" id="btStageBody"></div></section></div>
      <aside class="bt-log" id="btLog"><div class="bt-log-head" id="btLogHead"></div><div id="btLogSlot"></div>
        <form class="bt-log-write" onsubmit="event.preventDefault();Battle.writeLog()"><input type="text" id="btLogWrite" placeholder="Write what happens" aria-label="Write what happens (a story line in the log)" autocomplete="off"><button class="mini-btn" type="submit" title="Add it to the log as story (Enter)">Add</button></form></aside>
      <div class="bt-bottom" id="btBottom"></div><div id="btHelp"></div>`;
  }
  function draw() {
    const root = ensureRoot(); if (!root) return;
    const on = B.on;
    const tab = $('tab-play'); tab.classList.toggle('battle-on', on);
    if (!on) { placeLog(false); addClassicToggle(); hideDetail(); if (B.focusNext && S.combat.active) { const kb = B.focusNext.kb; B.focusNext = null; requestAnimationFrame(() => focusFirst('#actionsBar', kb)); } return; }
    skeleton(root);
    bindTurn();
    if (window.BattleMap && BattleMap.settle) { try { BattleMap.settle(); } catch (e) { console.error('Battle map:', e); } }
    if (window.Light) Light.beforeDraw();
    if (typeof drawPass === 'function') drawPass(drawNow); else drawNow();   // one sheet read and one feature profile for the whole redraw (js/party.js)
  }
  let battleW = 0;   // the battle screen's width, read before this redraw writes anything (no forced layout mid-redraw)
  function drawNow() {
    battleW = ($('battle') || {}).clientWidth || 0;
    setHTML($('btTop'), turnStrip());
    // the HP box sits in the party rail: read it before the rail is redrawn, or a typed number is lost
    const hpIn = $('btHpDelta'), keepHp = hpIn ? [hpIn.value, document.activeElement === hpIn] : null;
    // two parts, each redrawn only when it changes (a new target redraws the Enemies list, not the party cards)
    setHTML($('btPcs'), `<h2 class="bt-rail-h">Party</h2>${partyRail()}`); setHTML($('btFoes'), foeRail());
    const fn = $('btFoeName'), fc = $('btFoeCount'), keep = fn ? [fn.value, fc.value, fn.closest('details').open, document.activeElement === fn] : null;
    const boxes = [...document.querySelectorAll('#battle [id^="btdmg-"]')].map(b => [b.id, b.value, document.activeElement === b]);
    // with the grid shown it takes the cards' place: they fold into a drawer under it (still there for damage, conditions, legendary actions)
    const gridOn = !!(window.BattleMap && BattleMap.on && BattleMap.on()), cards = `<div class="bt-cards">${stage()}</div>`;
    setHTML($('btStageBody'), `${banner()}${gridOn && S.enemies.length ? `<details class="bt-foe-drawer" ${B.foesOpen || (window.Monsters && Monsters.picking) ? 'open' : ''} ontoggle="if(!(window.Monsters&&Monsters.picking))Battle.foesOpen=this.open"><summary>Enemy cards <span class="muted">(${S.enemies.length}: damage, conditions, legendary actions)</span></summary>${cards}</details>` : cards}${addEnemyRow()}`);
    if (keep) { $('btFoeName').value = keep[0]; $('btFoeCount').value = keep[1]; $('btFoeName').closest('details').open = keep[2]; if (keep[3]) $('btFoeName').focus(); }
    boxes.forEach(([id, v, f]) => { const b = $(id); if (b) { b.value = v; if (f) b.focus(); } });
    if (keepHp && $('btHpDelta')) { $('btHpDelta').value = keepHp[0]; if (keepHp[1]) $('btHpDelta').focus(); }
    $('btLog').classList.toggle('open', B.logOpen);
    setHTML($('btLogHead'), `<button class="mini-btn ghost" onclick="Battle.toggleLog()" title="Show or hide the log">📜 Log</button>
      <label class="muted" title="Advantage is worked out for you. Use this only to force the next roll.">Next roll <select onchange="setMode(this.value);Battle.render()">${['normal', 'adv', 'dis'].map(v => `<option value="${v}" ${rollMode === v ? 'selected' : ''}>${{ normal: 'Auto', adv: 'Force adv.', dis: 'Force dis.' }[v]}</option>`).join('')}</select></label>`);
    keepBarFocus(() => setHTML($('btBottom'), hotbar()));
    setHTML($('btHelp'), B.help ? helpCard() : '');
    placeLog(true);
    if (window.BattleMap) { try { BattleMap.update(); } catch (e) { console.error('Battle map:', e); } }
    if (B.focusNext) { const kb = B.focusNext.kb; B.focusNext = null; requestAnimationFrame(() => focusFirst('#btBottom', kb)); }
  }
  function focusFirst(sel, kb) {
    const bs = [...document.querySelectorAll(`${sel} .bt-act[data-uid]`)], b = bs.find(x => x.getAttribute('aria-disabled') !== 'true') || bs[0];
    if (!b) return; b.focus({ preventScroll: true }); barKb = kb; focusKb = kb; if (!kb) hideDetail();   // its detail box only for a keyboard start
  }
  function addClassicToggle() {
    const bar = $('combatBar'); if (!bar || !S.combat.active || bar.querySelector('.bt-back')) return;
    const b = document.createElement('button'); b.className = 'mini-btn bt-back'; b.textContent = '🗺️ Battle view'; b.title = 'Back to the battle screen';
    b.onclick = () => B.setClassic(false); bar.appendChild(b);
  }
  B.setClassic = v => { B.classic = v; try { localStorage.setItem('soloDndClassic', v ? '1' : '0'); } catch (e) {} if (has('renderPlay')) renderPlay(); render(); };
  // the log's write box: a story line on today's day (js/journal.js), like typing in the log itself
  B.writeLog = () => {
    const box = $('btLogWrite'), t = box ? box.value.trim() : ''; if (!t) return;
    const div = document.createElement('div'); div.className = 'log-entry'; div.innerHTML = esc(t);
    if (window.Journal) Journal.tag(div, 'story'); else div.dataset.kind = 'story';
    const log = $('log'); log.appendChild(div); log.scrollTop = log.scrollHeight; box.value = ''; saveData();
  };
  B.toggleLog = () => { B.logOpen = !B.logOpen; try { localStorage.setItem('soloDndBattleLog', B.logOpen ? '1' : '0'); } catch (e) {} render(); };

  function turnStrip() {
    const cur = S.combat.turn;
    const tokens = S.combat.order.map((o, i) => {
      if (isMemberId(o.id)) {
        const m = memberById(o.id); if (!m) return '';
        const hp = memberHP(m), d = memberData(m);
        return `<button class="bt-token pc ${i === cur ? 'current' : ''} ${memberDead(m) ? 'down' : ''}" onclick="switchMember('${m.id}')" title="${esc(memberName(m))} · initiative ${o.init}${m.control === 'auto' ? ' · computer plays' : ''}">
          <span class="bt-face">${memberFace(m)}</span>${sliver(hp.hp, hp.max)}<span class="bt-tok-cond">${condGlyphs(d.conditions || {}, d.exhaustion)}</span><span class="bt-init">${o.init}</span></button>`;
      }
      const e = S.enemies.find(x => x.id === o.id); if (!e || e.hp <= 0) return '';
      return `<button class="bt-token foe ${i === cur ? 'current' : ''}" onclick="Battle.fire(${e.id})" title="${esc(e.name)} · initiative ${o.init}">
        <span class="bt-face">${enemyFace(e)}</span>${sliver(e.hp, e.maxHp)}<span class="bt-tok-cond">${condGlyphs(e.conditions || {})}</span><span class="bt-init">${o.init}</span></button>`;
    }).join('');
    const dm = window.SoloDM ? `<button class="mini-btn bt-dm" onclick="SoloDM.open()" title="DM Mode: oracle, encounters, monsters, journal (D)">🔮 DM</button>` : '';
    return `<div class="bt-round">Round <strong>${S.combat.round}</strong></div><div class="bt-tokens">${tokens}</div>
      <div class="bt-top-btns">${dm}<label class="muted bt-automon" title="On: the computer plays the monsters' turns.\nOff: on a monster's turn you pick its attack and click the hero it goes for, as you do for your own attacks."><input type="checkbox" ${P.autoMonsters ? 'checked' : ''} onchange="setAutoMonsters(this.checked);Battle.render()"> 🤖 Monsters play themselves</label>
      ${typeof setAvgDamage === 'function' ? `<label class="muted bt-avgdmg" title="On: enemies deal the average damage printed in their stat block (2d8+4 is always 13; a Critical Hit doubles the dice: 22). Off: their damage is rolled."><input type="checkbox" ${P.avgDamage ? 'checked' : ''} onchange="setAvgDamage(this.checked);Battle.render()"> 📊 Average damage</label>` : ''}
      ${window.BattleMap ? `<button class="mini-btn ${BattleMap.on() ? 'on' : 'ghost'}" onclick="BattleMap.toggle()" title="Grid map: upload a map picture, drag tokens, distances in feet">🗺️ Map</button>` : ''}
      ${window.Light ? Light.sceneHTML() : ''}
      ${window.Situations ? Situations.sceneHTML() : ''}
      <button class="mini-btn ghost" onclick="Battle.help=!Battle.help;Battle.render()" title="Keyboard shortcuts (?)">? Keys</button>
      <button class="mini-btn ghost" onclick="Battle.setClassic(true)" title="Show the classic Play screen (character card, enemy controls)">Classic</button>
      <button class="mini-btn ghost" onclick="endCombat()">End combat</button></div>`;
  }

  function partyRail() {
    return P.members.map((m, i) => {
      const hp = memberHP(m), d = memberData(m), active = m.id === P.activeId;
      const turnNow = currentId() === m.id;
      const sa = B.armed && B.armed.kind === 'spell' ? B.armed : null;
      const swhy = sa ? spellTargetWhy(sa, m.id) : null, picked = sa && sa.picked.includes(m.id);
      const fa = sa ? null : foeArmed(), fwhy = fa ? heroWhy(fa, m) : null, fodds = fa && !fwhy && fa.kind === 'atk' ? enemyOdds(fa.e, fa.a, m) : null;
      const effs = active ? S.effects : d.effects, conc = active ? S.concentration : d.concentration;
      return `<div class="bt-pc ${active ? 'active' : ''} ${turnNow ? 'turn' : ''} ${memberDead(m) ? 'down' : hp.hp <= 0 ? 'ko' : ''} ${sa ? (swhy ? 'invalid' : 'valid') : fa ? (fwhy ? 'invalid' : 'valid') : ''} ${picked ? 'picked' : ''}" data-member="${m.id}"
        ${sa && !swhy ? `onclick="if(!event.target.closest('button,input,select'))Battle.pick('${m.id}')" title="Click to pick"` : sa ? `onclick="if(!event.target.closest('button,input,select,[role=button]'))Battle.pick('${m.id}')" title="${esc(`Can't: ${swhy}`)}"` : ''}
        ${fa && !fwhy ? `onclick="if(!event.target.closest('button,input,select'))Battle.foeHit('${m.id}')" title="${esc(`${fa.e.name} uses ${fa.a.name} on ${memberName(m)}`)}"` : fa ? `title="${esc(`Can't: ${fwhy}`)}"` : ''}>
        ${fodds ? `<div class="bt-foe-odds" title="${esc(`${fa.e.name}'s chance to hit with ${fa.a.name}`)}">🎯 ${pct(fodds.chance)}${fodds.mode === 'adv' ? ' ▲' : fodds.mode === 'dis' ? ' ▼' : ''}</div>` : fa && fwhy ? `<div class="bt-foe-odds no">🚫 ${esc(fwhy)}</div>` : ''}
        ${picked ? '<div class="bt-picked">✓</div>' : ''}
        <button class="bt-pc-face" onclick="switchMember('${m.id}')" title="Show ${esc(memberName(m))} (F${i + 1})">${memberFace(m)}</button>
        <div class="bt-pc-body"><div class="bt-pc-name"><span role="button" tabindex="0" onclick="switchMember('${m.id}')">${esc(memberName(m))}</span>
          <button class="bt-ctl" onclick="setControl('${m.id}','${m.control === 'auto' ? 'player' : 'auto'}');Battle.render()" title="${m.control === 'auto' ? 'Computer plays (click: you play)' : 'You play (click: computer plays)'}" aria-label="${esc(memberName(m))}: ${m.control === 'auto' ? 'computer plays' : 'you play'}. Switch">${m.control === 'auto' ? '🤖' : '🎮'}</button>
          <button class="bt-ctl" onclick="Battle.pickPortrait('${m.id}')" title="Portrait" aria-label="Portrait of ${esc(memberName(m))}">🖼️</button></div>
          ${hpBarHTML(hp.hp, hp.max, 'small')}${window.Light ? `<div class="bt-light-row">${Light.pickerHTML(m.id)}${window.Terrain ? Terrain.pickerHTML(m.id) : ''}</div>` : ''}
          <div class="bt-pc-meta">${memberDead(m) ? '<strong>☠️ Dead</strong> · ' : ''}AC ${esc(acFor(m, d))} · <span class="bt-conds">${condGlyphs(d.conditions || {}, d.exhaustion) || '<span class="muted">no conditions</span>'}</span></div>
          ${(c => c ? `<div class="chips bt-effects">${c}</div>` : '')((window.WildShape ? WildShape.chipHTML(m.id) : '') + (window.Summons ? Summons.chipHTML(m.id) : '') + (window.Mounts ? Mounts.chipHTML(m.id) : '') + (window.Ready ? Ready.chipHTML(m.id) : '') + (window.Hazards ? Hazards.chipHTML(m.id) : ''))}${effectChips(effs, conc && conc.spell, m.id)}${sa && !swhy ? memberSpellBadge(m) : ''}
          ${active ? activeExtras() : ''}</div></div>`;
    }).join('') + (P.members.length < 4 ? `<button class="mini-btn ghost bt-add" onclick="addAlly()">＋ Ally</button>` : '');
  }
  // The rail's Enemies list: with the party above it, the text equivalent of the map (every creature's name, side, AC, HP and
  // conditions, UI-05). A row is a button that does what a click on the foe's card or token does (target it, or fire at it).
  function foeRail() {
    if (!S.enemies.length) return '';
    const pv = playerView(), spellArmed = B.armed && B.armed.kind === 'spell';
    return `<h2 class="bt-rail-h">Enemies</h2>` + [...S.enemies].sort((a, b) => (a.hp <= 0) - (b.hp <= 0)).map(e => {
      const down = e.hp <= 0 || e.gone || e.fled, tgt = S.targetId === e.id && !down, cur = currentId() === e.id;
      const why = down ? (e.fled ? 'fled' : e.gone ? 'gone' : 'down') : spellArmed ? spellTargetWhy(B.armed, e.id) : B.armed ? validTarget(e) : null;
      const conds = activeConds(e.conditions || {}).map(cap);
      const hpText = down ? '' : pv ? healthWord(e.hp, e.maxHp) : `${Math.max(0, e.hp)}/${e.maxHp}`;   // as the card shows it (WCAG 2.5.3)
      const label = [e.name, `AC ${e.ac}`, hpText, ...conds, 'enemy', down ? why : '', cur ? 'its turn' : '', tgt ? 'your target' : '', B.armed && why && !down ? `can't target: ${why}` : ''].filter(Boolean).join(', ');
      return `<button class="bt-foe ${tgt ? 'targeted' : ''} ${cur ? 'turn' : ''} ${down ? 'down' : ''} ${B.armed && !down ? (why ? 'invalid' : 'valid') : ''}" data-foe="${e.id}" onclick="Battle.fire(${e.id})" aria-label="${esc(label)}"${down ? ' aria-disabled="true"' : ''}>
        <span class="bt-foe-top"><span class="bt-foe-name">${esc(e.name)}</span> <span class="bt-foe-ac">AC ${esc(e.ac)}</span></span>
        ${down ? '' : pv ? `<span class="bt-hpword">${healthWord(e.hp, e.maxHp)}</span>` : hpBarHTML(e.hp, e.maxHp, 'small')} ${conds.length ? `<span class="bt-foe-cond">${esc(conds.join(', '))}</span>` : ''}</button>`;
    }).join('');
  }
  function acFor(m, d) {
    const fx = FXo();
    if (fx && fx.acOf) { try { const v = fx.acOf(m.id); if (v) return v; } catch (e) {} }
    return d.ac || '?';
  }
  function activeExtras() {
    const hp = parseInt($('charHP').value) || 0;
    const ds = S.deathSaves || {};
    const r = pcRestrictions();
    const blocked = Object.entries(r.blocked).filter(([k]) => k !== 'standUp').map(([k, why]) => `<span class="chip chip-block" title="${esc(why)}">🚫 ${({ action: 'Actions', bonus: 'Bonus', reaction: 'Reactions', move: 'Moving', speak: 'Speaking', attack: 'Attacking' })[k] || k}</span>`).join('');
    const effects = S.trackers.filter(t => t.isToggledOn).map(t => `<span class="chip chip-good" title="${esc(t.desc || '')}">⚡ ${esc(t.name)}</span>`).join('');
    return `<div class="bt-pc-extra">
      ${(() => { const dz = has('clearDisarmed') ? disarmedChipHTML() : ''; return effects || blocked || dz ? `<div class="chips">${effects}${blocked}${dz}</div>` : ''; })()}
      ${(() => { const sp = window.FX && FX.spendHTML ? FX.spendHTML() : ''; return sp ? `<div class="chips bt-spend">${sp}</div>` : ''; })()}
      ${conditionChipsHTML(S.conditions, k => `setCondition('${k}', false)`, 'addPlayerCondition(this.value)', S.exhaustion)}
      <div class="bt-hpin"><input type="number" id="btHpDelta" placeholder="HP" min="0"><button class="mini-btn" onclick="Battle.hp(-1)" title="Take damage">🩸</button><button class="mini-btn" onclick="Battle.hp(1)" title="Heal">💚</button></div>
      ${hp <= 0 && !memberDead(activeMember()) ? ((ds.successes || 0) >= 3 ? `<div class="bt-ds" title="Three death save successes. No more death saves unless they take damage. Healing wakes them.">🛌 Stable at 0 HP</div>`
        : `<div class="bt-ds">Death saves ✓${ds.successes || 0} ✗${ds.failures || 0} <button class="mini-btn primary" onclick="rollDeathSave()">🎲 Roll</button></div>`) : ''}
    </div>`;
  }
  B.hp = sign => { const v = $('btHpDelta'); if (!v || !v.value) return; $('hpDelta').value = v.value; applyHPChange(sign); };

  function banner() {
    const id = currentId();
    if (B.armed && B.armed.kind === 'spell') {
      const a = B.armed, n = a.picked.length;
      const whom = a.who === 'allies' ? 'party member' : 'enemy';
      if (a.darts) return `<div class="bt-banner armed">✨ <strong>${esc(a.name)}</strong>: aim ${a.max} ${a.shot}s. Click an enemy once for each ${a.shot}: click the same one again to put more on it <span class="muted">(Enter casts · Esc cancels)</span>
        <button class="mini-btn primary" onclick="Battle.castPicked()" ${n ? '' : 'disabled'} title="${n && n < a.max ? `The ${a.max - n} ${a.shot}s not aimed go to the enemies picked, in turn` : `Cast ${esc(a.name)}`}">Cast (${n}/${a.max})</button></div>`;
      return `<div class="bt-banner armed">✨ <strong>${esc(a.name)}</strong>: pick ${a.max >= 99 ? `the ${whom === 'enemy' ? 'enemies' : 'party members'} in its area` : a.max > 1 ? `up to ${a.max} ${whom === 'enemy' ? 'enemies' : 'party members'}${a.any ? ' (or party members)' : ''}` : `a ${whom}${a.any ? ' (or a party member)' : ''}`} <span class="muted">(click cards · Enter casts · Esc cancels)</span>
        ${a.max > 1 ? ` <button class="mini-btn primary" onclick="Battle.castPicked()" ${n ? '' : 'disabled'}>Cast (${a.max >= 99 ? n : `${n}/${a.max}`})</button>` : ''}</div>`;
    }
    if (B.armed) {
      const name = B.armed.kind === 'weapon' ? (S.weapons.find(w => w.id === B.armed.id) || {}).name : 'Manual spell attack';
      const t = B.turn(), keys = shortcutsOn();
      // the map's hit-chance tag, as text (UI-05): "85% to hit the Ogre, 7 to 14 slashing"
      const tg = currentTarget(), why = tg ? validTarget(tg) : 'none', o = tg && !why ? oddsFor(tg) : null;
      const type = o && o.dmg ? (String(o.dmg).match(/^[\dd+\-\s]+\s([a-z]+)$/i) || [])[1] : null;
      const odds = o ? ` ${pct(o.chance)} to hit ${esc(tg.name)}${o.max ? `, ${o.min} to ${o.max} ${type ? esc(type) : 'damage'}` : ''}.` : '';
      return `<div class="bt-banner armed">🎯 <strong>${esc(name || 'Attack')}</strong> ready.${odds} <span class="muted">Click an enemy${keys && o ? `, or press <kbd>Enter</kbd> to strike ${esc(tg.name)}` : ''}${keys ? '. <kbd>[</kbd> <kbd>]</kbd> change the target' : ''}. <kbd>Esc</kbd> cancels.</span>${t.attacks > 0 ? ` · <strong>${t.attacks}</strong> attack${t.attacks > 1 ? 's' : ''} left` : ''}</div>`;
    }
    if (isMemberId(id) && id !== P.activeId && memberById(id)) {
      const m = memberById(id);
      return `<div class="bt-banner">👁️ Viewing <strong>${esc(memberName(activeMember()))}</strong>. It's <strong>${esc(memberName(m))}</strong>'s turn. <button class="mini-btn" onclick="switchMember('${m.id}')">↩ Back to ${esc(memberName(m))}</button></div>`;
    }
    if (isMemberId(id)) {
      const m = memberById(id);
      if (m && m.control === 'auto') return `<div class="bt-banner">🤖 <strong>${esc(memberName(m))}</strong> is acting…</div>`;
      return `<div class="bt-banner you">▶ <strong>${esc(memberName(m))}</strong>'s turn: pick an action below.</div>`;
    }
    const e = S.enemies.find(x => x.id === id);
    // The creature whose turn it was is down or gone (it fell on its own turn, or the one after it fled): no turn banner for it.
    if (e && (e.hp <= 0 || e.gone || e.fled)) return `<div class="bt-banner">⏭️ ${P.autoMonsters ? 'On to the next turn…' : `<strong>${esc(e.name)}</strong> is out of the fight: press Next.`}</div>`;
    if (!e) return '';
    if (P.autoMonsters) return `<div class="bt-banner foe">👹 <strong>${esc(e.name)}</strong>'s turn…</div>`;
    if (aiBusy(e.id)) return `<div class="bt-banner foe">🤖 The AI is playing <strong>${esc(e.name)}</strong>'s turn…</div>`;
    const fa = foeArmed();
    if (fa) return `<div class="bt-banner armed foe-armed">🎯 <strong>${esc(e.name)}: ${esc(fa.a.name)}</strong>: click the hero it goes for <span class="muted">(Esc or right-click cancels)</span></div>`;
    return `<div class="bt-banner foe foe-pick">👹 <strong>${esc(e.name)}</strong>'s turn: pick its attack in the bar below, then click the hero it goes for.
      <button class="mini-btn" onclick="Battle.aiTurn(${e.id})" ${foeActed(e.id) ? 'disabled title="It has already acted this turn"' : 'title="The computer picks what it does and who it goes for, for this turn only"'}>🤖 Let the AI decide</button></div>`;
  }
  // ---------- a monster's turn played by hand (Auto attack off) ----------
  // As with a hero's attacks: its attacks and abilities fill the bar at the bottom; pick one, then click the hero card it goes
  // for (the cards show its chance to hit). It stays picked for its next attack (Multiattack); Esc or right-click puts it down.
  // 🤖 Let the AI decide plays this one turn for you. Its card keeps its own buttons too.
  const turnKey = id => `${S.combat.round}:${S.combat.turn}:${id}`;
  const aiBusy = id => B.aiBusy === turnKey(id);
  const foeActed = id => B.foeActed === turnKey(id);
  B.acted = id => aiBusy(id) || foeActed(id);           // setAutoMonsters (js/party.js) must not give it a second turn
  // The monster whose turn it is, when you play it: null on a hero's turn, with Auto attack on, or when it is out of the fight.
  function foeTurn() {
    const id = currentId(); if (id === null || id === undefined || isMemberId(id) || P.autoMonsters) return null;
    const e = S.enemies.find(x => x.id === id); return e && e.hp > 0 && !e.gone && !e.fled ? e : null;
  }
  // { kind: 'atk' | 'abil', idx, e, a } for the attack or ability picked this turn
  function foeArmed() {
    const e = foeTurn(), f = B.foeArmed; if (!e || !f || f.key !== turnKey(e.id) || aiBusy(e.id)) return null;
    const a = f.kind === 'abil' ? ((window.Monsters && Monsters.abilities ? Monsters.abilities(e) : [])[f.idx]) : (e.attacks || [])[f.idx];
    return a ? { kind: f.kind, idx: f.idx, e, a } : null;
  }
  // Why the picked attack can't go to this hero (null: it can)
  function heroWhy(f, m) {
    if (memberDead(m)) return 'Dead';
    if (!memberUp(m) && f.kind !== 'atk') return 'Down';     // an attack may still go for a hero at 0 HP (a death save failure; a hit from within 5 ft is a critical)
    const r = enemyRestrictions(f.e);
    if (!canAttackTarget(r, m.id)) { const w = (r.cantAttackWhy || {})[m.id]; return w ? `It can't attack them: ${w}` : "It won't attack its charmer"; }
    if (window.Hide && Hide.seenBy && !Hide.seenBy(f.e, [m]).length) return "It can't see them";
    const hw = f.kind === 'atk' && window.Monsters && Monsters.holdWhy ? Monsters.holdWhy(f.e, f.a, m.id) : null; if (hw) return hw;      // it holds another hero with that attack
    return null;
  }
  function foeItems(e) {
    const r = enemyRestrictions(e), busy = aiBusy(e.id), fa = foeArmed(), out = [];
    const busyWhy = busy ? 'The AI is playing this turn' : null;
    const atkWhy = a => busyWhy || blockReason(r, ['attack', 'action']) || (window.Monsters && Monsters.attackWhy ? Monsters.attackWhy(e, a) : null) || null;      // per attack: a pounce's follow-up attack stays open when the others are spent
    // "or 2d8 + 2 if it moved 20+ feet", "or 1d4 if the swarm is Bloodied": the other dice in brackets (a Goat's Ram has no dice but those; js/monsters.js M.altLabel)
    const dmg = a => [(a.damage || []).filter(d => d && d.dice && !d.alt && !d.if).map(d => `${d.dice}${d.type ? ' ' + d.type : ''}`).join(' + '), window.Monsters && Monsters.altLabel ? Monsters.altLabel(e, a) : ''].filter(Boolean).join(' ');
    (e.attacks || []).forEach((a, i) => out.push({ group: `👹 ${esc(e.name)}`, cost: 'action', icon: /ranged/.test(a.kind || '') && !/melee/.test(a.kind || '') ? '🏹' : '🗡️', name: a.name,
      sub: `${hitText(e, a)}${dmg(a) ? ' · ' + dmg(a) : ''}`, armed: !!fa && fa.kind === 'atk' && fa.idx === i, why: atkWhy(a), run: `Battle.foeArm(${i})`,
      tip: `${e.name}: ${a.name} ${hitText(e, a)}${dmg(a) ? `, ${dmg(a)}` : ''}. Pick it, then click the hero it attacks.` }));
    const abil = window.Monsters && Monsters.abilities ? Monsters.abilities(e) : [];
    abil.forEach((ab, i) => out.push({ group: '✴️ Abilities', cost: ab.slot === 'bonus' ? 'bonus' : 'action', icon: ab.spell ? '🔮' : ab.area ? '💥' : '✴️', name: ab.name,
      sub: ab.spellKind === 'attack' ? `+${ab.toHit}` : ab.spellKind === 'darts' ? `×${ab.rays} darts` : `${String(ab.abil || '').toUpperCase()} ${ab.dc || ''}`.trim(), armed: !!fa && fa.kind === 'abil' && fa.idx === i,
      why: busyWhy || r.blocked[ab.slot === 'bonus' ? 'bonus' : 'action'] || (Monsters.actionWhy ? Monsters.actionWhy(e, ab) : null) || (Monsters.useWhy ? Monsters.useWhy(e, ab) : null) || null, run: `Battle.foeAbil(${i})`,
      tip: ab.area ? `${ab.name}: an area. Tick who is in it on ${e.name}'s card, then roll the saves.` : ab.count > 1 ? `${ab.name}: ${ab.who}. Tick who it targets on ${e.name}'s card, then roll the saves.` : `${ab.name}: pick it, then click the hero it goes for.${ab.spellKind === 'darts' ? ` With several heroes in range, split the darts on ${e.name}'s card.` : ''}` }));
    // move, then a named attack (a Jaculi's Spring, a Maelephant Nomad's Reckless Charge; js/monsters.js): at the hero picked on its card
    const ups = P.members.filter(m => memberUp(m)), sel = B.enemyTarget && ups.some(m => m.id === B.enemyTarget) ? B.enemyTarget : (ups[0] || {}).id;
    (window.Monsters && Monsters.lungeList && sel !== undefined ? Monsters.lungeList(e, sel) : []).forEach((L, i) => out.push({ group: '✴️ Abilities', cost: L.slot === 'bonus' ? 'bonus' : 'action', icon: '🐾', name: L.name, sub: L.sub,
      why: busyWhy || L.why || null, run: `Monsters.lunge(${e.id}, ${i}, '${sel}')`, tip: `${L.tip} It goes for ${memberName(memberById(sel))}${ups.length > 1 ? ' (the hero chosen on its card)' : ''}.` }));
    if (window.Hide && Hide.cardHTML(e)) out.push({ group: 'Other', cost: 'action', icon: '🔎', name: 'Search', why: busyWhy || r.blocked.action || null, run: `Hide.search(${e.id})`, tip: 'Its action: a Wisdom (Perception) check to find the hidden characters' });
    if (window.Grapple && Grapple.cardHTML(e)) out.push({ group: 'Other', cost: 'action', icon: '🤼', name: 'Break free', why: busyWhy || r.blocked.action || null, run: `Grapple.escape(${e.id})`, tip: 'Its action: a check to end the grapple' });
    out.push({ group: 'Other', cost: 'free', icon: '🤖', name: 'Let the AI decide', why: busyWhy || (foeActed(e.id) ? 'It has already acted this turn' : null), run: `Battle.aiTurn(${e.id})`, tip: 'The computer picks what it does and who it goes for, for this turn only' });
    out.forEach(x => { if (x.why) x.run = ''; });     // greyed out: no click or number key (Hide.search / Grapple.escape don't check)
    return out;
  }
  B.foeArm = idx => {
    const e = foeTurn(); if (!e || aiBusy(e.id)) return;
    const a = (e.attacks || [])[idx]; if (!a) return;
    const why = blockReason(enemyRestrictions(e), ['attack', 'action']); if (why) return refuse(`${e.name} can't attack: ${why}`);
    const f = B.foeArmed;
    B.foeArmed = f && f.key === turnKey(e.id) && f.kind === 'atk' && f.idx === idx && !f.fired ? null : { kind: 'atk', idx, key: turnKey(e.id) };   // the same key again puts it down (pressed again after its attack, it stays picked)
    B.armed = null; render();
  };
  // Who is in the area, or the dart split, is picked on its card: bring that row into view (the card can be below the map)
  const showPick = () => requestAnimationFrame(() => { const x = document.querySelector('.bt-abil-pick'); if (x && Monsters.picking) x.scrollIntoView({ block: 'nearest' }); });
  B.foeAbil = idx => {
    const e = foeTurn(); if (!e || aiBusy(e.id) || !window.Monsters) return;
    const ab = (Monsters.abilities(e) || [])[idx]; if (!ab) return;
    B.foeArmed = null;
    if (ab.area || ab.count > 1) { Monsters.click(e.id, idx, ''); render(); showPick(); return; }        // an area, or creatures of its choice: who is ticked on its card
    B.foeArmed = { kind: 'abil', idx, key: turnKey(e.id) };
    B.armed = null; render();
  };
  // The hero card clicked while a monster's attack or ability is picked
  B.foeHit = mid => {
    const f = foeArmed(); if (!f) return;
    const m = memberById(mid), why = m ? heroWhy(f, m) : 'Nobody there';
    if (why) return refuse(`${f.e.name} can't go for ${m ? memberName(m) : 'that'}: ${why}`);
    B.enemyTarget = m.id;
    if (f.kind === 'abil') { B.foeArmed = null; Monsters.click(f.e.id, f.idx, m.id); }
    else { enemyAttack(f.e.id, f.idx, m.id); if (B.foeArmed) B.foeArmed.fired = true; }   // stays picked for its next attack
    if (!foeTurn()) B.foeArmed = null;
    render(); if (f.kind === 'abil') showPick();
  };
  // The computer plays the current monster's turn once (the sheet's tactics, or DM Mode's Toolbox AI), then the turn passes.
  B.aiTurn = id => {
    const e = foeTurn();
    if (!e || String(e.id) !== String(id) || aiBusy(e.id) || foeActed(e.id) || typeof autoMonsterTurn !== 'function') return false;
    B.aiBusy = turnKey(e.id); B.armed = null; B.foeArmed = null;
    logMsg(`🤖 The AI plays **${e.name}**'s turn.`);   // logMsg escapes it
    try { autoMonsterTurn(e); } catch (x) { console.error('Battle.aiTurn', x); B.aiBusy = null; }
    render(); if (has('renderPlay')) renderPlay();
    return true;
  };

  function stage() {
    const curId = currentId();
    const enemies = [...S.enemies].sort((a, b) => (a.hp <= 0) - (b.hp <= 0));
    if (!enemies.length) return '<div class="muted">No enemies. Add some below or from DM Mode.</div>';
    return enemies.map(e => {
      const down = e.hp <= 0, targeted = S.targetId === e.id, isCur = curId === e.id;
      const spellArmed = B.armed && B.armed.kind === 'spell';
      const why = spellArmed ? spellTargetWhy(B.armed, e.id) : B.armed ? validTarget(e) : null;
      const odds = B.armed && !why && !spellArmed ? oddsFor(e) : null;
      const sOdds = spellArmed && !why ? spellOdds(e) : '';
      const picked = spellArmed ? B.armed.picked.filter(x => x === e.id).length : 0;
      const mind = window.SoloDM && SoloDM.solo && SoloDM.solo.mind ? (() => { try { return SoloDM.solo.mind(e.id); } catch (x) { return null; } })() : null;
      const pv = playerView();
      const hpShow = pv ? `<div class="bt-hpword">${healthWord(e.hp, e.maxHp)}</div>` : hpBarHTML(e.hp, e.maxHp, 'small');
      const exp = B.expanded[e.id];
      const own = isCur && !down && !P.autoMonsters && !aiBusy(e.id);     // its own turn, played by hand (not while the AI plays it)
      const attacks = (own ? enemyAttackButtons(e)
        : !isCur && !down && !P.autoMonsters && S.combat.active && window.Monsters && Monsters.legendaryHTML ? Monsters.legendaryHTML(e, legendTarget()) : '')
        + (own && window.Hide ? Hide.cardHTML(e) : '') + (own && window.Grapple ? Grapple.cardHTML(e) : '') + (window.KnockOut ? KnockOut.cardHTML(e) : '');      // its Search action while a character is hidden (js/hide.js)   // Legendary Actions between turns (js/monsters.js)
      return `<div class="bt-card ${targeted ? 'targeted' : ''} ${down ? 'down' : ''} ${isCur ? 'current' : ''} ${B.armed ? (why ? 'invalid' : 'valid') : ''} ${picked ? 'picked' : ''}" data-enemy="${e.id}"
          onclick="if(!event.target.closest('button,input,select'))Battle.fire(${e.id})" title="${why ? esc("Can't target: " + why) : spellArmed ? 'Click to pick' : B.armed ? 'Click to attack' : 'Click to target'}">
        ${picked ? (B.armed.darts ? `<button class="bt-picked" onclick="Battle.unpick(${e.id})" title="${picked} ${esc(B.armed.shot)}${picked > 1 ? 's' : ''} on ${esc(e.name)}. Click to take one back">✓ ×${picked}</button>` : `<div class="bt-picked">✓${picked > 1 ? ` ×${picked}` : ''}</div>`) : ''}
        <div class="bt-card-top"><span class="bt-face big">${enemyFace(e)}</span>
          <div class="bt-card-name"><strong>${targeted ? '🎯 ' : ''}${esc(e.name)}</strong><span class="muted">AC ${esc(e.ac)}${e.cr !== undefined ? ` · CR ${esc(e.cr)}` : ''}</span>
          ${mind ? `<span class="bt-intent" title="${esc(mind.text || '')}">${esc(mind.label || ((window.SRDEngine && SRDEngine.solo && SRDEngine.solo.INTENT_LABEL) || {})[mind.tag] || cap(String(mind.tag || '')))}</span>` : ''}${e.fearless ? '<span class="bt-intent" title="Never flees or surrenders">Fearless</span>' : ''}${e.notes ? `<span class="bt-intent" title="${esc(e.notes)}">📝 Notes</span>` : ''}</div>
          <button class="bt-more" onclick="Battle.expanded[${e.id}]=!Battle.expanded[${e.id}];Battle.render()" title="Damage, heal, conditions, stat block">⋯</button></div>
        ${hpShow}
        ${window.Range ? Range.cardHTML(e) : ''}${window.Light && !down ? `<div class="bt-light-row">${Light.pickerHTML(e)}${window.Terrain ? Terrain.pickerHTML(e) : ''}</div>` : ''}
        <div class="bt-card-cond">${condGlyphs(e.conditions || {})}</div>
        ${why && B.armed && !down ? `<div class="bt-why">🚫 ${esc(why)}</div>` : ''}
        ${odds ? oddsBadge(odds) : ''}${sOdds}
        ${effectChips(e.effects, null, e.id)}${window.Monsters && !pv ? Monsters.cardHTML(e) : ''}
        ${attacks}
        ${exp ? `<div class="bt-card-edit"><div class="bt-foe-edit"><input type="text" value="${esc(e.name)}" title="Name" onchange="Battle.editFoe(${e.id}, 'name', this.value)">
            <label title="Armor Class">AC <input type="number" min="1" value="${esc(e.ac)}" onchange="Battle.editFoe(${e.id}, 'ac', this.value)"></label>
            <label title="Hit Point maximum">Max HP <input type="number" min="1" value="${esc(e.maxHp)}" onchange="Battle.editFoe(${e.id}, 'maxHp', this.value)"></label></div>
          ${!(e.attacks || []).length ? `<div class="bt-foe-edit" title="Give this foe an attack"><select id="btfa-kind-${e.id}"><option value="melee">Melee</option><option value="ranged">Ranged</option></select> +<input type="number" id="btfa-hit-${e.id}" value="3" style="width:44px"> <input type="text" id="btfa-dmg-${e.id}" placeholder="1d6+1 slashing" style="width:110px"><button class="mini-btn" onclick="Battle.addFoeAttack(${e.id})">Add attack</button></div>` : ''}
          ${e.notes ? `<div class="muted bt-foe-notes">📝 ${esc(e.notes)}</div>` : ''}
          ${window.Monsters && Monsters.statBlockHTML ? Monsters.statBlockHTML(e) : ''}
          <div class="bt-hpin"><input type="number" class="dmg-in" id="btdmg-${e.id}" placeholder="amt" min="0" onkeydown="if(event.key==='Enter')Battle.enemyHP(${e.id}, -1)"><button class="mini-btn" onclick="Battle.enemyHP(${e.id}, -1)" title="Damage">🩸</button><button class="mini-btn" onclick="Battle.enemyHP(${e.id}, 1)" title="Heal">💚</button><button class="mini-btn ghost" onclick="removeEnemy(${e.id})" title="Remove" aria-label="Remove">✕</button></div>
          ${conditionChipsHTML(e.conditions || {}, k => `setEnemyCondition(${e.id}, '${k}', false)`, `addEnemyCondition(${e.id}, this.value)`)}</div>` : ''}
      </div>`;
    }).join('');
  }
  // Damage or heal an enemy from the box on its card (its own id, so it never reads the hidden classic tracker).
  B.enemyHP = (id, sign) => {
    const e = S.enemies.find(x => String(x.id) === String(id)); const box = $(`btdmg-${id}`);
    const v = parseInt(box && box.value) || 0; if (!e || v <= 0) { if (box) box.focus(); return; }
    const before = e.hp;
    if (sign < 0) logMsg(`🩸 ${damageEnemy(e, v)} (took ${v})`);
    else { e.hp = Math.min(e.maxHp, e.hp + v); logMsg(`💚 ${e.name} heals ${v} (${e.hp}/${e.maxHp}).`); saveData(); }
    if (e.hp !== before) floatOn(`[data-enemy="${e.id}"]`, `${e.hp < before ? '−' : '+'}${Math.abs(e.hp - before)}`, e.hp < before ? 'dmg' : 'heal');
    render();
  };
  function legendTarget() { const t = P.members.filter(m => memberUp(m)); return B.enemyTarget && t.some(m => m.id === B.enemyTarget) ? B.enemyTarget : (t[0] || {}).id; }
  function enemyAttackButtons(e) {
    const atks = e.attacks || [];
    const why0 = blockReason(enemyRestrictions(e), ['attack', 'action']);
    const targets = P.members.filter(m => memberUp(m));
    const sel = B.enemyTarget && targets.some(m => m.id === B.enemyTarget) ? B.enemyTarget : (targets[0] || {}).id;
    const abil = window.Monsters && targets.length ? Monsters.buttonsHTML(e, sel) : '';      // Fire Breath, Frightful Presence... (js/monsters.js)
    if (!atks.length && !abil) return '';
    const tm = memberById(sel);
    return `<div class="bt-eatk">${targets.length > 1 ? `<select onchange="Battle.enemyTarget=this.value;Battle.render()">${targets.map(m => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>→ ${esc(memberName(m))}</option>`).join('')}</select>` : ''}
      ${atks.map((a, i) => { const o = tm ? enemyOdds(e, a, tm) : null, why = why0 || (window.Monsters && Monsters.attackWhy ? Monsters.attackWhy(e, a, sel) : null); return `<button class="mini-btn ${why ? 'blocked' : ''}" title="${esc(why ? "Can't attack: " + why : e.name + ' attacks')}" onclick="enemyAttack(${e.id}, ${i}, '${sel}')">👹 ${esc(a.name)} ${hitText(e, a)}${o ? ` · ${pct(o.chance)}${o.mode === 'adv' ? ' ▲' : o.mode === 'dis' ? ' ▼' : ''}` : ''}</button>`; }).join('')}${abil}</div>`;
  }
  // ---------- the Adventure campaign (engine.html) ----------
  // Reads the saved campaign, never writes it: engine.html applies the fight's result (engine/bridge.js).
  let campCache = { raw: null, game: null };
  function campaignGame() {
    const E = window.SRDEngine; if (!E || !E.createGame || !E.registerModule) return null;
    let raw = null; try { raw = localStorage.getItem('soloDndEngineGame'); } catch (e) { return null; }
    if (!raw) return null;
    if (campCache.raw === raw) return campCache.game;
    let game = null;
    try {
      const st = JSON.parse(raw); if (!st || !st.campaign || !st.campaign.module) throw 0;
      if (!E.MODULES || !E.MODULES[st.campaign.module]) {   // packs imported in engine.html are kept in this browser
        try { JSON.parse(localStorage.getItem('soloDndModules') || '[]').forEach(p => { try { E.registerModule(p); } catch (x) {} }); } catch (x) {}
      }
      if (!E.MODULES || !E.MODULES[st.campaign.module]) throw 0;
      game = E.createGame({ state: st });
    } catch (e) { game = null; }
    campCache = { raw, game };
    return game;
  }
  // The current scene's encounters that can still be fought.
  // The campaign scene the party is in: { id, title } (null without a campaign).
  B.campaignScene = () => { const g = campaignGame(); if (!g) return null; try { const c = g.context(); return c && c.scene ? { id: c.scene.id, title: c.scene.title || c.scene.id } : null; } catch (e) { return null; } };
  // the people of the current scene with their attitude (js/influence.js reads it)
  B.campaignNpcs = () => { const g = campaignGame(); if (!g) return []; try { return (g.context() || {}).npcs || []; } catch (e) { return []; } };
  B.campaignEncounters = () => {
    const g = campaignGame(); if (!g) return [];
    try { const ctx = g.context(); return (ctx.encounters || []).filter(e => !['defeated', 'avoided', 'not yet'].includes(e.status)).map(e => ({ ...e, scene: ctx.scene && ctx.scene.title })); } catch (e) { return []; }
  };
  // The encounter as the adventure pack wrote it (for flags a saved survivor may have lost).
  // Free play keeps it in the places made in play (scene packs, a converted save's place); else the module it came from.
  function campaignEncDef(c, id) {
    const pack = { places: c.extraScenes || [], module: (SRDEngine.MODULES || {})[c.convertedFrom || c.module] || null };
    let found = null; const seen = new Set();
    (function walk(o, depth) { if (found || !o || typeof o !== 'object' || depth > 8 || seen.has(o)) return; seen.add(o);
      if (!Array.isArray(o) && o.id === id && Array.isArray(o.creatures)) { found = o; return; }
      (Array.isArray(o) ? o : Object.values(o)).forEach(v => walk(v, depth + 1)); })(pack, 0);
    return found;
  }
  // Spawns the encounter in a scratch copy of the campaign and copies its creatures (pack creatures, survivors and their HP) onto the sheet.
  B.loadEncounter = id => {
    if (S.combat.active) return refuse('Finish this fight first');
    const g = campaignGame(); if (!g) return refuse('No Adventure campaign is running (start one on the 📚 Adventure tab)');
    const scratch = SRDEngine.createGame({ state: JSON.parse(JSON.stringify(g.getState())) });
    const st0 = scratch.getState();
    if (st0.combat && st0.combat.active) {   // an encounter already under way in engine.html: take its creatures as they are
      const active = Object.entries(st0.campaign.encounters || {}).find(([, v]) => v === 'active');
      if (!active || active[0] !== id) return refuse('Another fight is under way on the 📚 Adventure tab');
    } else {
      // runAuto false: only put the creatures on the table. Letting the scratch copy play its opening turns could kill or
      // drive off a foe before the sheet ever saw it (the fight then loaded one creature short).
      const r = scratch.dispatch({ type: 'startEncounter', encounter: id, runAuto: false });
      if (!r.ok) return refuse(r.error || "Couldn't start that encounter");
    }
    const st = scratch.getState();
    const foes = Object.values(st.creatures).filter(c => c.encounter === id && c.side === 'enemy' && !c.dead && !c.gone && c.hp > 0);
    if (!foes.length) return refuse('That encounter has no foes left');
    S.enemies = S.enemies.filter(e => e.hp > 0 && !e.campaign);   // clear the last fight's leftovers
    const MON = SRDEngine.MONSTERS || {};
    const encDef = campaignEncDef(st.campaign, id);
    foes.forEach(c => {
      // "srd:goblin-warrior" is the SRD monster "goblin-warrior": the sheet looks monsters up by the bare name
      const bare = String(c.monster || '').replace(/^[a-z0-9]+:/i, ''); const known = MON[bare] || null; const slug = known ? bare : c.monster;
      const crDef = encDef && (encDef.creatures || []).find(x => (x.name ? x.name === c.name : x.ref === c.monster)) || null;
      const fearless = c.fearless || (encDef && encDef.fearless) || (crDef && crDef.fearless) || /construct|undead|ooze/i.test(c.type || (known && known.type) || '') || /fights? to the death|never (flees?|surrenders?)/i.test(`${c.notes || ''} ${(encDef && (encDef.notes || encDef.tactics)) || ''}`);
      // creatures that are always Invisible (Invisible Stalker)
      const traits = (c.traits || (known && known.traits) || []);
      const conditions = {}; Object.keys(c.conditions || {}).forEach(k => { if (c.conditions[k]) conditions[k] = { source: 'campaign' }; });
      if (traits.some(t => /^invisibility$/i.test((t && t.name) || ''))) conditions.invisible = { source: 'Invisibility' };
      // what the encounter's notes set up on the creature (a potion drunk in round 1, Resistance): shown as effect chips, applied to damage
      const effects = (c.effects || []).filter(x => x && x.name && x.mods && Object.keys(x.mods).length).map(x => ({ name: x.name, mods: JSON.parse(JSON.stringify(x.mods)), source: 'campaign' }));
      // two foes with one name are numbered as the Add box does (Ogre, Ogre 2); campaignName keeps the campaign's own for the report
      const name = c.name ? freeFoeNames(String(c.name))[0] : c.name;
      S.enemies.push({ id: newId(), name, ...(name !== c.name ? { campaignName: c.name } : {}), hp: c.hp, maxHp: c.maxHp, ac: c.ac, initBonus: c.initBonus || 0, init: '', conditions, monster: slug, slug, cr: c.cr, xp: c.xp, speed: c.speed,
        senses: c.senses || (known && known.senses) || '', size: c.size || (known && known.size) || '', type: c.type || (known && known.type) || '',
        attacks: (c.attacks || []).map(a => ({ name: a.name, toHit: a.toHit, kind: a.kind, damage: a.damage || [] })), intention: c.intention || null, npc: c.npc || null, campaign: id, ...(fearless ? { fearless: true } : {}), ...(c.notes ? { notes: c.notes } : {}), ...(effects.length ? { effects } : {}) });
    });
    P.campaignEncounter = id;
    S.targetId = (S.enemies.find(e => e.hp > 0) || {}).id || null;
    const def = B.campaignEncounters().find(e => e.id === id) || {};
    logMsg(`📜 **${def.title || id}** from the campaign: ${S.enemies.filter(e => e.campaign === id).map(e => `${e.name} (${e.hp}/${e.maxHp} HP)`).join(', ')}. The result goes back to the campaign when the fight ends.`);
    // the encounter's note, and what it already did to the foes
    const setUp = S.enemies.filter(e => e.campaign === id).map(e => { const bits = Object.keys(e.conditions || {}).filter(k => k !== 'invisible').map(cap).concat((e.effects || []).map(x => x.name)); return bits.length ? `${e.name}: ${bits.join(', ')}` : ''; }).filter(Boolean);
    if ((encDef && encDef.note) || setUp.length) logMsg(`📝 ${encDef && encDef.note ? encDef.note + ' ' : ''}${setUp.length ? `*Applied: ${setUp.join('; ')}.*` : ''}`);
    if (has('renderEnemies')) renderEnemies(); if (has('renderPlay')) renderPlay(); saveData(); render();
    return true;
  };
  B.forEncounter = id => { P.campaignEncounter = id || null; saveData(); render(); };
  // Start combat with a surprise choice (2024: the surprised side rolls Initiative with Disadvantage).
  B.start = () => { const sel = $('btSurprise'); startCombat({ surprise: sel ? sel.value || null : null }); };
  function campaignBar() {
    const list = B.campaignEncounters();
    const cur = P.campaignEncounter;
    const pick = list.length ? `<label class="muted" title="Fights from the campaign on the 📚 Adventure tab. The result goes back to the campaign when the fight ends.">📜 <select id="btCampEnc">${list.map(e => `<option value="${esc(e.id)}" ${e.id === cur ? 'selected' : ''}>${esc(e.title || e.id)}${e.status === 'lost' ? ' (survivors)' : e.status === 'active' ? ' (under way)' : ''}${e.creatures ? ` · ${esc(e.creatures)}` : ''}</option>`).join('')}</select></label>
      <button class="mini-btn" onclick="Battle.loadEncounter($('btCampEnc').value)" title="Put this encounter's foes on the sheet">Load foes</button>` : '';
    const tag = cur ? `<span class="chip chip-good" title="This fight's result goes to this campaign encounter">📜 ${esc((list.find(e => e.id === cur) || {}).title || cur)} <a href="#" onclick="Battle.forEncounter(null);return false;" title="Not a campaign fight">✕</a></span>` : '';
    return pick || tag ? `<span class="bt-campaign">${pick}${tag}</span>` : '';
  }
  B.campaignBar = campaignBar;
  const SURPRISE_SEL = `<label class="muted" title="2024 rules: whoever is surprised rolls Initiative with Disadvantage"><select id="btSurprise"><option value="">No surprise</option><option value="foes">Foes are surprised</option><option value="party">We are surprised</option></select></label>`;
  // The out-of-combat bar on the Play screen: Start Combat with surprise, and the campaign's encounters.
  wrap('renderCombatBar', (o, a) => {
    const res = o(...a);
    const el = $('combatBar');
    if (el && !S.combat.active) {
      const btn = el.querySelector('button.primary'); if (btn) btn.setAttribute('onclick', 'Battle.start()');
      el.insertAdjacentHTML('beforeend', SURPRISE_SEL + campaignBar());
    }
    return res;
  });

  function addEnemyRow() {
    return `<details class="bt-addfoe"><summary>➕ Add enemies</summary><div class="inline-group">
      <input type="text" id="btFoeName" placeholder="SRD monster or any name" list="monsterList"><input type="number" id="btFoeCount" placeholder="×1" min="1" max="12">
      <button class="primary" onclick="Battle.addFoe()">Add</button></div></details>`;
  }
  // Closest SRD monster for a typed name: exact, else the shortest name containing it (or contained in it).
  function guessMonster(txt) {
    const M = window.SRDEngine && SRDEngine.MONSTERS; if (!M) return null;
    const t = txt.toLowerCase().trim(); if (!t) return null;
    const keys = Object.keys(M);
    const exact = keys.find(k => M[k].name.toLowerCase() === t); if (exact) return exact;
    const hits = keys.filter(k => M[k].name.toLowerCase().includes(t) || (t.length > 3 && t.includes(M[k].name.toLowerCase())));
    return hits.sort((a, b) => M[a].name.length - M[b].name.length)[0] || null;
  }
  B.guessMonster = guessMonster;
  B.addFoe = () => {
    const n = $('btFoeName'); if (!n || !n.value.trim()) return;
    const typed = n.value.trim(); const slug = guessMonster(typed);
    const M = window.SRDEngine && SRDEngine.MONSTERS;
    const exact = slug && M[slug].name.toLowerCase() === typed.toLowerCase();
    $('newEnemyName').value = slug ? M[slug].name : typed; if (has('onEnemyNameInput')) onEnemyNameInput();
    $('newEnemyCount').value = $('btFoeCount').value || 1;
    const before = S.enemies.length; addEnemy();
    const added = S.enemies.slice(before);
    if (slug && !exact) logMsg(`🔎 "${typed}" isn't an SRD monster name: using the ${M[slug].name} stat block. Rename it from its card's ⋯ menu.`);
    if (!slug) { added.forEach(e => { B.expanded[e.id] = true; }); logMsg(`✏️ "${typed}" isn't in the monster list, so it starts with 10 HP and AC 10. Set its HP, AC and an attack on its card.`); }
    if (S.combat.active) added.forEach(e => { if (!S.combat.order.some(o => o.id === e.id) && has('joinCombat')) joinCombat(e); });
    render();
  };
  // Edit a foe from its card: name, AC, max HP, and a simple attack for a custom foe.
  B.editFoe = (id, k, v) => {
    const e = S.enemies.find(x => String(x.id) === String(id)); if (!e) return;
    if (k === 'name') { const nm = String(v || '').trim(); if (nm) e.name = nm; }
    if (k === 'ac') { const n = parseInt(v); if (n > 0) e.ac = n; }
    if (k === 'maxHp') { const n = parseInt(v); if (n > 0) { const lost = (e.maxHp || n) - e.hp; e.maxHp = n; e.hp = Math.max(0, n - Math.max(0, lost)); } }
    saveData(); if (has('renderEnemies')) renderEnemies(); render();
  };
  B.addFoeAttack = id => {
    const e = S.enemies.find(x => String(x.id) === String(id)); if (!e) return;
    const hit = parseInt(($(`btfa-hit-${id}`) || {}).value) || 0, dmg = (($(`btfa-dmg-${id}`) || {}).value || '').trim() || '1d6';
    const ranged = (($(`btfa-kind-${id}`) || {}).value) === 'ranged';
    const m = /^(.*?)(?:\s+(\w+))?$/.exec(dmg); const dice = /\d*d\d+/i.test(m[1]) || /^\d+$/.test(m[1]) ? m[1].replace(/\s+/g, '') : '1d6';
    e.attacks = (e.attacks || []).concat([{ name: ranged ? 'Ranged attack' : 'Attack', kind: ranged ? 'ranged' : 'melee', toHit: hit, ...(ranged ? { range: [80, 320] } : { reach: 5 }), damage: [{ dice, type: (m[2] || 'bludgeoning').toLowerCase() }] }]);
    logMsg(`✏️ ${e.name} gets an attack: +${hit}, ${dice}.`);
    saveData(); render();
  };

  // ---------- hotbar ----------
  function slotFor(s) {
    const lvl = spellLevelNum(s.level); if (!lvl) return 0;
    if (freeOf(s)) return lvl;
    if (window.Spells && Spells.noSlot && Spells.noSlot(s)) return -1;   // a feature's shared cast (Geomantic Invocation), used: no slot casts it
    for (let i = lvl; i <= 9; i++) if (S.spellSlots[i].max - S.spellSlots[i].used > 0) return i;
    return -1;
  }
  function items() {
    const out = [];
    const r = pcRestrictions();
    const atkBlock = pcAttackBlock(null);
    (window.Equip ? Equip.wielded() : S.weapons).forEach(w => {      // only the weapons of the two sets (js/equipment.js)
      const p = weaponPreview(w, currentTarget());
      const wr = window.Range && Range.weaponReach ? Range.weaponReach(w) : null;
      const reachSub = wr ? (wr.ranged ? ` · ${wr.normal}/${wr.long} ft` : wr.thrown ? ` · throw ${wr.normal}/${wr.long}` : wr.reach > 5 ? ` · reach ${wr.reach}` : '') : '';
      const reachTip = wr ? (wr.ranged ? ` Range ${wr.normal}/${wr.long} ft (Disadvantage past ${wr.normal} ft).` : wr.thrown ? ` Melee (reach ${wr.reach} ft), or thrown at a foe out of reach: range ${wr.normal}/${wr.long} ft (Disadvantage past ${wr.normal} ft).` : ` Melee, reach ${wr.reach} ft.`) : '';
      const inHand = has('weaponsInHand') ? weaponsInHand(w) : 1, counted = (parseInt(w.qty) || 1) > 1 || !!w.thrown;
      const gone = inHand <= 0 ? `No ${w.name} left in hand: thrown. Pick the thrown weapons up first.` : null;
      const rangeTxt = wr ? (wr.ranged ? `${wr.normal}/${wr.long} ft` : wr.thrown ? `reach ${wr.reach} ft, thrown ${wr.normal}/${wr.long} ft` : `reach ${wr.reach} ft`) : '';
      out.push({ uid: `w:${w.id}`, cat: 'common', det: { range: rangeTxt, hit: fmtMod(p.toHit), dmg: p.dmg }, group: 'Weapons', cost: 'attack', icon: w.range === 'ranged' ? '🏹' : '⚔️', name: w.name, sub: `${fmtMod(p.toHit)} · ${p.dmg.replace(/\s+\w+$/, '')}${reachSub}${counted ? ` · ×${inHand}` : ''}${window.Poisons && Poisons.coated(w.id) ? ' · ☠️' : ''}`,
        why: atkBlock || gone || attackWhy() || (window.Ammo ? Ammo.why(w) : '') || (window.Equip ? Equip.why(w) : '') || null, armed: B.armed && B.armed.kind === 'weapon' && B.armed.id === w.id, run: `Battle.arm('weapon', ${w.id})`, tip: `${w.name}: ${fmtMod(p.toHit)} to hit, ${p.dmg}${p.max ? ` (${p.min}–${p.max})` : ''}.${reachTip} Pick it, then a target.` });
    });
    if (window.Equip) Equip.bar().forEach(x => out.push(x));      // the other weapon set, the off-hand Light attack
    { const th = has('thrownWeapons') ? thrownWeapons() : [];
      if (th.length) out.push({ uid: 'pickup', cat: 'common', group: 'Weapons', cost: 'free', icon: '🎯', name: 'Pick up thrown', sub: `×${th.reduce((n, x) => n + x.n, 0)}`, why: null, run: 'pickUpThrown()',
        tip: `Take the thrown weapons back (${thrownText(th)}). Free after the fight; during one you have to be where they landed.` }); }
    if ($('spellAbility').value) out.push({ uid: 'spellAtk', cat: 'spells', det: { hit: fmtMod(spellHit()) }, group: 'Weapons', cost: 'free', costText: 'None: it only rolls a d20, it casts nothing', icon: '🔮', name: 'Roll spell attack (manual)', sub: fmtMod(profBonus() + abilMod($('spellAbility').value) + spellAtkBonus()),
      why: atkBlock, armed: B.armed && B.armed.kind === 'spellAtk', run: `Battle.arm('spellAtk')`, tip: 'Only for a spell the app does not roll itself (one cast outside the app, or typed by hand without an attack). Casting a spell from its own button already rolls its attack: do not use this as well. It spends nothing; the spell you cast spends the action.' });
    if (window.Grapple && S.combat.active) Grapple.bar().forEach(a => out.push({ uid: `g:${a.kind}`, cat: 'common', group: 'Weapons', cost: 'attack', icon: a.icon, name: a.name, sub: a.sub, why: atkBlock || attackWhy() || a.why || null, run: `Battle.unarmed('${a.kind}')`, tip: a.tip }));
    STANDARD.forEach(a => {
      if (a.key === 'stand' && !isOn(S.conditions.prone)) return;
      out.push({ uid: `std:${a.key}`, cat: 'common', group: 'Actions', cost: a.cost, icon: a.icon, name: a.name, sub: a.key === 'stand' ? `${Math.ceil(speedNow() / 2)} ft` : '', why: standardWhy(a), run: `Battle.standard('${a.key}')`, tip: a.text });
    });
    S.trackers.filter(t => t.max > 0 || t.toggleEffects || t.roll).forEach(t => {
      const cost = t.toggleEffects && t.isToggledOn ? 'free' : costOf(t);
      const empty = t.max > 0 && t.used >= t.max && !t.isToggledOn;
      const pool = t.max > 0 && (t.pool || t.max > 20);
      // more than 7 dots are wider than the button and ran over its neighbours (Blackstaff, 20 charges): a number instead
      const pips = t.max > 7 && !pool ? `<span class="pips num">${t.max - t.used}/${t.max}</span>`
        : t.max > 0 && !pool ? `<span class="pips">${Array.from({ length: t.max }, (_, i) => `<i class="${i < t.max - t.used ? 'full' : ''}"></i>`).join('')}</span>` : '';
      const incap = r.blocked.action && r.blocked.bonus && !t.isToggledOn && t.name !== 'Relentless Endurance' ? r.blocked.action : null;
      out.push({ uid: `t:${t.name}`, cat: t.toggleEffects && costOf(t) === 'free' ? 'passive' : 'common', group: 'Features', cost, icon: t.toggleEffects ? (t.isToggledOn ? '🔥' : '⚡') : t.heals ? '💚' : '🌀', name: t.name,
        sub: pool ? `${t.max - t.used}/${t.max}` : t.roll ? expandRoll(t.roll) : '', pips, on: t.isToggledOn, spent: empty,
        why: incap || (t.isToggledOn ? null : costWhy(cost) || condWhy(cost) || (FXo() && FXo().barWhy ? FXo().barWhy(t) || null : null)), run: `useFeature(${t.id})`, tip: `${t.desc || t.name}${has('rechargeLabel') && rechargeLabel(t) ? ` (↻ ${rechargeLabel(t)})` : ''}` });
    });
    // a way out of what a monster did to you (Escape grapple) or to an ally (Wake): js/monsters.js
    if (window.Monsters && Monsters.pcActions) Monsters.pcActions().forEach(a => out.push({ uid: `m:${a.id}`, cat: 'common', group: 'Actions', cost: a.cost, icon: a.icon, name: a.name, sub: a.sub || '', why: costWhy(a.cost) || condWhy(a.cost) || a.why || null, run: `Battle.monsterAct('${a.id}')`, tip: a.text }));
    const fx = FXo();
    if (fx && fx.extraActions) { try { (fx.extraActions() || []).forEach(a => out.push({ uid: `x:${a.id}`, cat: /^fx:(Poison|Scroll|Item) /.test(String(a.id)) ? 'items' : a.toggle && (a.cost || 'free') === 'free' ? 'passive' : 'common', group: 'Features', cost: a.cost || 'free', icon: a.icon || '✴️', name: a.name, sub: a.sub || '', why: a.why || costWhy(a.cost || 'free') || condWhy(a.cost || 'free'), run: `Battle.extra('${String(a.id).replace(/'/g, '')}')`, tip: a.text || a.name })); } catch (e) {} }
    const conc = S.concentration;
    const concData = conc ? spellData({ name: conc.spell }) : null;
    const repCost = (concData && concData.repeat) || 'bonus';
    if (conc && (REPEAT_SPELLS.includes(conc.spell) || (concData && concData.repeat)) && S.spells.some(x => x.name === conc.spell)) {
      out.push({ uid: 'repeat', cat: 'spells', group: 'Spells', cost: repCost, icon: '🗡️', name: `${conc.spell}`, sub: 'attack again', why: blockReason(r, [repCost]) || costWhy(repCost),
        armed: B.armed && B.armed.repeat, run: 'Battle.repeatSpell()', tip: `${repCost === 'bonus' ? 'Bonus Action' : 'Action'}: use your ${conc.spell} again (no slot, while you concentrate).` });
    }
    // End Concentration on purpose: no action needed (2024 rules), any time
    if (conc) out.push({ uid: 'endConc', cat: 'spells', group: 'Spells', cost: 'free', costText: 'Free: no action needed, any time', icon: '🧠', name: `End ${conc.spell}`, sub: 'stop concentrating',
      why: null, run: 'Battle.endConc()', tip: `Stop concentrating on ${conc.spell}: the spell and its effects end now.` });
    [...S.spells].sort((a, b) => spellLevelNum(a.level) - spellLevelNum(b.level)).forEach(s => {
      const lvl = spellLevelNum(s.level), slot = slotFor(s), cost = divineOf(s) ? 'free' : costOf(s, 'spell');
      const sd = spellData(s) || {};
      out.push({ uid: `s:${s.name}`, cat: 'spells', det: { range: sd.range || s.range || '', hit: sd.attack ? fmtMod(spellHit()) : '', dc: sd.save ? `DC ${spellDC()} ${String(sd.save).toUpperCase()}${sd.saveHalf ? ' (half on a success)' : ''}` : '', dmg: s.damage ? (!lvl && sd.cantripScale ? cantripDice(s.damage) : s.damage) : '', conc: sd.concentration ? (sd.duration || 'yes') : '' }, group: 'Spells', cost, icon: lvl ? '✨' : '✴️', name: s.name, sub: `${lvl ? 'Lvl ' + lvl : 'Cantrip'}${s.damage ? ' · ' + (!lvl && sd.cantripScale ? cantripDice(s.damage) : s.damage) : ''}`, slot: lvl || 0,
        why: longWhy(s) || (window.WildShape && WildShape.blocked ? WildShape.blocked(s) || null : null) || blockReason(r, [cost]) || costWhy(cost) || (slot < 0 ? null : slotWhy(s)) || (slot < 0 ? (window.Spells && Spells.noSlot && Spells.noSlot(s) ? 'Its one cast per Long Rest is used' : `No level ${lvl}+ slot left`) : null) || (S.combat.active && /^shield$/i.test(String(s.name).trim()) ? 'Only when an attack hits you: the app offers it then' : null), spent: slot < 0, armed: B.armed && B.armed.kind === 'spell' && B.armed.id === s.id, run: `Battle.castUI(${s.id})`, tip: `${s.name}${lvl ? (freeOf(s) ? ' (free cast: once per Long Rest, no slot)' : ` (uses a level ${slot > 0 ? slot : lvl} slot)`) : ' (cantrip)'}${s.damage ? `: ${s.damage}` : ''}` });
    });
    if (window.Metamagic) Metamagic.bar().forEach(x => out.push(x));      // the Sorcerer's Metamagic options (js/metamagic.js)
    passives(out).forEach(x => out.push(x));
    return out;
  }
  // The character's features that need no button (Sneak Attack, Expertise...): information only, under the Passives filter.
  function passives(out) {
    const base = n => String(n || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '').trim().toLowerCase();
    // features that share a word and differ by their bracket ("Variable Trait (1st)", "(2nd)": distinct in their pack) are each their own line
    // (one with a card of its own, "Variable Trait (1st)" with uses, is on the bar already)
    const full = n => String(n || '').trim().toLowerCase(), key = f => (f.def && f.def.distinct ? full(f.name) : base(f.name));
    const names = out.map(x => x.name).concat(S.trackers.map(t => t.name)), taken = new Set(names.map(base).concat(names.map(full)));
    let list = [];
    try { list = (FXo() && FXo().profile ? FXo().profile().list : null) || []; } catch (e) { return []; }
    const seen = new Set();
    return list.filter(f => f && f.name && !taken.has(key(f)) && !seen.has(key(f)) && seen.add(key(f))).map(f => ({ uid: `p:${f.name}`, cat: 'passive', info: true, group: 'Passive', cost: 'passive', icon: '🔹',
      name: f.name, sub: f.source || '', why: null, run: '', tip: (f.def && f.def.text) || f.name }));
  }
  // The spell attack bonus (a multiclass spell: its class's ability, js/multiclass.js)
  function spellHit() { const ab = (window.MC && MC.castAbility && MC.castAbility()) || $('spellAbility').value; return ab ? profBonus() + abilMod(ab) + spellAtkBonus() : 0; }
  B.monsterAct = id => {
    const a = window.Monsters ? Monsters.pcActions().find(x => x.id === id) : null; if (!a) return;
    const why = costWhy(a.cost) || condWhy(a.cost) || a.why; if (why) return refuse(`Can't use ${a.name}: ${why}`);
    if (Monsters.pcAct(id)) spend(a.cost);
    render();
  };
  B.extra = id => {
    const fx = FXo(); const a = fx && fx.extraActions ? (fx.extraActions() || []).find(x => String(x.id) === String(id)) : null; if (!a) return;
    const why = costWhy(a.cost || 'free') || condWhy(a.cost || 'free'); if (why) return refuse(`Can't use ${a.name}: ${why}`);
    const res = a.run(); if (res !== false && a.cost && a.cost !== 'free' && !a.spends) spend(a.cost); render();   // false: the feature refused (no target, nothing left), so nothing is spent
  };
  const FILTERS = [['all', 'All'], ['common', 'Common'], ['spells', 'Spells'], ['items', 'Items'], ['passive', 'Passives'], ['custom', 'Custom']];
  // The bar is grouped by what an option costs; 'attack' is one attack of the Attack action.
  const GROUPS = [['action', 'Action', c => c === 'action' || c === 'attack'], ['bonus', 'Bonus Action', c => c === 'bonus'], ['reaction', 'Reaction', c => c === 'reaction'],
    ['free', 'Free and movement', c => c === 'free' || c === 'move'], ['passive', 'Passive', c => c === 'passive']];
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];
  let keyed = [], details = {};
  try { const f = localStorage.getItem('soloDndBarFilter'); if (f && FILTERS.some(([k]) => k === f)) B.filter = f; } catch (e) {}
  B.setFilter = f => { B.filter = f; B.arranging = false; try { localStorage.setItem('soloDndBarFilter', f); } catch (e) {} render(); };
  // Custom: the player's own buttons in their order, kept with the character (S.fx.hotbar.custom, a list of button ids).
  const custom = () => (S.fx && S.fx.hotbar && Array.isArray(S.fx.hotbar.custom)) ? S.fx.hotbar.custom : [];
  function setCustom(list) { if (!S.fx || typeof S.fx !== 'object') S.fx = {}; S.fx.hotbar = Object.assign({}, S.fx.hotbar, { custom: list }); saveData(); render(); }
  B.pin = uid => { if (!uid) return; const c = custom(); setCustom(c.includes(uid) ? c.filter(u => u !== uid) : c.concat([uid])); };
  B.moveCustom = (uid, dir) => { const c = custom().slice(), i = c.indexOf(uid), j = i + dir; if (i < 0 || j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; setCustom(c); };
  B.arrange = on => { B.arranging = on === undefined ? !B.arranging : !!on; render(); };
  function inFilter(x, f) {
    if (f === 'all') return !x.info;
    if (f === 'slots') return x.slot > 0;                                              // older filters, still accepted from code
    if (f === 'action' || f === 'bonus' || f === 'reaction') return x.cost === f || (f === 'action' && x.cost === 'attack');
    return x.cat === f;
  }
  function detailHTML(x) {
    const d = x.det || {}, cost = x.costText ? x.costText : x.cost === 'attack' ? 'Action (one attack of the Attack action)' : x.cost === 'passive' ? 'Passive: always on, no button' : COST_LABEL[x.cost] || x.cost || '';
    const rows = [['Cost', cost], ['Range', d.range], ['To hit', d.hit], ['Save', d.dc], ['Damage', d.dmg], ['Concentration', d.conc]].filter(([, v]) => v);
    return `<strong>${x.icon || ''} ${esc(x.name)}</strong>${x.sub ? ` <span class="muted">${esc(x.sub)}</span>` : ''}<table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table>`
      + `${x.why ? `<div class="bt-det-why">Can't: ${esc(x.why)}</div>` : ''}${x.tip ? `<div class="bt-det-tip">${esc(x.tip)}</div>` : ''}`;
  }
  B.detailOf = uid => details[uid] || '';
  // One detail box for the whole bar, outside the bar (the bar scrolls and would clip it). Shown for the hovered or focused button.
  let detBox = null, detFor = null;
  function showDetail(btn) {
    const html = btn && (btn.closest('#actionsBar') ? playDetails : details)[btn.dataset.uid]; if (!html) return hideDetail();
    if (!detBox || !detBox.isConnected) { detBox = document.createElement('div'); detBox.id = 'btDetail'; detBox.className = 'bt-detail'; detBox.setAttribute('role', 'tooltip'); document.body.appendChild(detBox); }
    detFor = btn; detBox.innerHTML = html; detBox.style.display = 'block';
    const r = btn.getBoundingClientRect(), w = detBox.offsetWidth, h = detBox.offsetHeight;
    detBox.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 4, r.left + r.width / 2 - w / 2))}px`;
    detBox.style.top = `${r.top - h - 8 >= 4 ? r.top - h - 8 : r.bottom + 8}px`;
  }
  function hideDetail() { detFor = null; if (detBox) detBox.style.display = 'none'; }
  B.hideDetail = hideDetail;
  const barBtn = el => el && el.closest ? el.closest('#btBottom .bt-act[data-uid], #actionsBar .bt-act[data-uid]') : null;
  // A redraw under a resting mouse makes the browser send a mouseover with the pointer where it was: that must not take the box
  // away from the button that has the keyboard focus (only a real move of the mouse does).
  let lastXY = '';
  document.addEventListener('mousemove', ev => { lastXY = `${ev.clientX},${ev.clientY}`; }, true);
  document.addEventListener('mouseover', ev => {
    const xy = `${ev.clientX},${ev.clientY}`, still = xy === lastXY; lastXY = xy;
    const b = barBtn(ev.target); if (!b) return;
    const f = barBtn(document.activeElement); if (still && f && f !== b) return;
    showDetail(b);
  });
  document.addEventListener('mouseout', ev => { const b = barBtn(ev.target); if (b && barBtn(ev.relatedTarget) !== b) { const f = barBtn(document.activeElement); if (f && f !== b) showDetail(f); else hideDetail(); } });
  document.addEventListener('focusin', ev => { const b = barBtn(ev.target); if (b) showDetail(b); });
  document.addEventListener('focusout', ev => { const b = barBtn(ev.target); if (b && !barBtn(ev.relatedTarget) && detFor === b) hideDetail(); });
  // after a redraw: the focused button comes back (same id), and so does its detail box
  function keepBarFocus(draw) {
    const f = barBtn(document.activeElement), uid = f ? f.dataset.uid : null, hov = detFor && !f ? detFor.dataset.uid : null, kb = barKb;
    const ft = document.activeElement && document.activeElement.closest && document.activeElement.closest('#btBottom [role="tab"][data-filter]');   // a filter tab with the focus
    draw(); barKb = kb;
    if (ft && !ft.isConnected) { const n = document.querySelector(`#btBottom [role="tab"][data-filter="${ft.dataset.filter}"]`); if (n) n.focus({ preventScroll: true }); }
    if (uid) { const n = [...document.querySelectorAll('#btBottom .bt-act[data-uid]')].find(b => b.dataset.uid === uid); if (n) { if (n !== f) { n.focus({ preventScroll: true }); barKb = kb; } showDetail(n); } else hideDetail(); }
    else if (hov) { const n = [...document.querySelectorAll('#btBottom .bt-act[data-uid]')].find(b => b.dataset.uid === hov); if (n && n.matches(':hover')) showDetail(n); else hideDetail(); }
    else if (detFor && !detFor.isConnected) hideDetail();
  }
  B.focusBar = () => { const b = document.querySelector('#btBottom .bt-act[data-uid]'); if (b) { barKb = true; b.focus(); } };
  // The bar has keyboard focus (B, Tab, ← →), not focus left behind by a click: only then do the arrows walk it (:focus-visible turns on with any key press).
  let barKb = false, pointerAt = 0, focusKb = false;   // focusKb: the focused element was reached by keyboard (or script), not by a click
  document.addEventListener('pointerdown', () => { barKb = false; focusKb = false; pointerAt = Date.now(); }, true);
  document.addEventListener('focusin', ev => { focusKb = Date.now() - pointerAt > 500; if (barBtn(ev.target) && focusKb) barKb = true; });
  function hotbar() {
    const fe = foeTurn();                   // a monster's turn played by hand: its attacks fill the bar
    const all = fe ? foeItems(fe) : items();
    all.forEach((x, i) => { if (!x.uid) x.uid = `f:${i}`; });
    const arranging = !fe && !!B.arranging, f = fe ? 'all' : arranging ? 'arrange' : B.filter;
    const mineC = custom();
    let sections;
    if (f === 'custom') sections = [['custom', 'Custom', mineC.map(u => all.find(x => x.uid === u)).filter(Boolean)]].filter(g => g[2].length);
    else { const shown = all.filter(x => arranging || inFilter(x, f)); sections = GROUPS.map(([k, l, test]) => [k, l, shown.filter(x => test(x.cost))]).filter(g => g[2].length); }
    keyed = []; details = {};
    sections = sections.map(([k, l, list]) => [k, l, list.map(x => { details[x.uid] = detailHTML(x); const key = !arranging && x.run && keyed.length < KEYS.length ? KEYS[keyed.push(x.run) - 1] : ''; return { ...x, key }; })]);
    const t = B.turn(), mine = myTurn();
    const tb = window.Terrain && Terrain.budget ? Terrain.budget() : null;     // flying uses the Fly Speed (js/terrain.js)
    const budget = tb ? tb.total : moveBudget(), left = tb ? tb.left : Math.max(0, budget - t.move);
    const actUsed = t.action && !t.extraActions;
    // Budget chips: the shape (● ▲ ◆) repeats the colour and the words say what is left, so colour is not the only cue (UI-05)
    const mark = (kind, used, label, left) => `<span class="bt-mark ${kind} ${used ? 'used' : ''}" data-mark="${kind}" title="${label}${used ? ' (used)' : ''}"><span aria-hidden="true">${COST_MARK[kind]}</span> ${label}: <b>${used ? 'used' : left || 'ready'}</b></span>`;
    const actLeft = t.attacks > 0 ? `${t.attacks} attack${t.attacks > 1 ? 's' : ''} left` : '';
    let slots = '', firstShown = false;
    for (let i = 1; i <= 9; i++) {
      const sl = S.spellSlots[i];
      if (sl && sl.max) { const first = !firstShown && sl.max - sl.used > 0; if (first) firstShown = true;
        slots += `<span class="bt-slotgrp slot-group" data-lvl="${i}" data-first="${sl.max - sl.used > 0 ? '1' : '0'}" title="Level ${i} slots"><em>${i}</em>${Array.from({ length: sl.max }, (_, j) => `<i class="${j < sl.max - sl.used ? 'full' : ''}"></i>`).join('')}</span>`; }
    }
    // "Left this turn": one strip across the screen above the bar (Product Definition, Combat screen)
    const hud = fe ? `<div class="bt-hud bt-left foe-hud"><span class="bt-left-name">Left this turn</span><span class="bt-face">${enemyFace(fe)}</span> <strong>${esc(fe.name)}</strong><span class="muted">${foeArmed() ? 'click the hero it goes for' : 'pick its attack, then click a hero'}</span></div>` : `<div class="bt-hud bt-left ${mine ? '' : 'idle'}">
        <span class="bt-left-name">${(am => am && mine ? `${esc(memberName(am))}'s turn` : 'Left this turn')(activeMember())}</span>
        <div class="bt-marks">${mark('action', actUsed && !t.attacks, 'Action', actLeft)}${t.extraActions ? `<span class="bt-x">+${t.extraActions}</span>` : ''}${mark('bonus', t.bonus, 'Bonus')}${mark('reaction', t.reaction, 'Reaction')}</div>
        <div class="bt-movebar" title="Movement left this turn"><div class="bt-movefill" style="width:${budget ? Math.round(100 * left / budget) : 0}%"></div><span>${left} / ${budget} ft</span></div>
        <div class="bt-move-btns">${mine ? `<span class="muted">Back off</span><button class="mini-btn" onclick="Battle.move(5)" title="Move 5 ft away from every foe">5 ft</button><button class="mini-btn" onclick="Battle.move(15)" title="Move 15 ft away from every foe">15</button><button class="mini-btn" onclick="Battle.move('all')" title="Use the rest of your movement to get away">All</button>` : ''}</div>
        ${targetNowHTML()}
        ${t.dodging ? '<div class="bt-atkleft">🛡️ Dodging</div>' : ''}
        ${slots ? `<div class="bt-slots slot-line">${slots}</div>` : ''}${resources()}</div>`;
    const pinned = new Set(mineC);
    const btn = x => barButton(x, arranging, pinned);
    const empty = f === 'custom' ? '<span class="muted">Your own bar is empty. Press Arrange, then click the buttons you want here.</span>' : '<span class="muted">Nothing in this filter.</span>';
    // Action, Bonus Action and Reaction always stand side by side (an empty one says so); buttons fill two rows, left to right
    if (f !== 'custom') { const have = new Set(sections.map(g => g[0])); sections = GROUPS.filter(([k]) => have.has(k) || (['action', 'bonus', 'reaction'].includes(k) && sections.length)).map(([k, l]) => sections.find(g => g[0] === k) || [k, l, []]); }
    // two rows of buttons; three when Action, Bonus Action and Reaction would not fit side by side in two (a 1280px window):
    // the bar is the window less the Active box, End turn and padding (312px); a button and its gap are 82px, a group's frame 24px
    const barW = (battleW || ($('battle') || {}).clientWidth) - 312, cols = (n, r) => Math.max(1, Math.ceil(n / r));
    const rows = barW > 0 && sections.slice(0, 3).reduce((w, g) => w + cols(g[2].length, 2) * 82 + 24, 0) > barW ? 3 : 2;
    const bar = sections.map(([k, l, list]) => `<div class="bt-group g-${k} ${list.length ? '' : 'empty'}"><div class="bt-glabel">${l}</div><div class="bt-row" style="grid-template-columns:repeat(${cols(list.length, rows)},auto)">${list.length ? list.map(btn).join('') : `<span class="muted bt-none">${k === 'reaction' ? 'No reaction' : 'None'}</span>`}</div></div>`).join('') || empty;
    // the bar shows whose options? The foe on its hand-played turn, else the party member on screen
    const am = fe ? null : activeMember(), ahp = am ? memberHP(am) : null;
    const activeBox = fe ? `<div class="bt-active foe"><span class="bt-face big">${enemyFace(fe)}</span><div class="bt-active-body"><div class="bt-glabel">Active</div><strong>${esc(fe.name)}</strong>${playerView() ? `<div class="bt-hpword">${healthWord(fe.hp, fe.maxHp)}</div>` : hpBarHTML(fe.hp, fe.maxHp, 'small')}<span class="muted">AC ${esc(fe.ac)}</span></div></div>`
      : am ? `<div class="bt-active"><button class="bt-pc-face" onclick="switchMember('${am.id}')" title="${esc(memberName(am))}">${memberFace(am)}</button><div class="bt-active-body"><div class="bt-glabel">Active</div><strong>${esc(memberName(am))}</strong>${hpBarHTML(ahp.hp, ahp.max, 'small')}<span class="muted">AC ${esc(acFor(am, memberData(am)))}</span>${window.Equip && am.id === P.activeId ? Equip.activeHTML() : ''}</div></div>` : '';
    const order = arranging ? `<div class="bt-custom-edit"><span class="muted">Your bar, in order:</span> ${mineC.length ? mineC.map((u, i) => { const x = all.find(y => y.uid === u); return `<span class="bt-pin-chip" data-uid="${esc(u)}"><button class="mini-btn ghost" onclick="Battle.moveCustom(this.parentNode.dataset.uid,-1)" ${i ? '' : 'disabled'} aria-label="Move left">◀</button>${x ? `${x.icon} ${esc(x.name)}` : `<span class="muted">${esc(u.replace(/^\w+:/, ''))} (not available now)</span>`}<button class="mini-btn ghost" onclick="Battle.moveCustom(this.parentNode.dataset.uid,1)" ${i < mineC.length - 1 ? '' : 'disabled'} aria-label="Move right">▶</button><button class="mini-btn ghost" onclick="Battle.pin(this.parentNode.dataset.uid)" aria-label="Take off your bar">✕</button></span>`; }).join('') : '<span class="muted">nothing yet: click buttons below to add them.</span>'}</div>` : '';
    const cur = currentId(), sp = shortcutsOn() ? ' aria-keyshortcuts="Space"' : '';
    const endBtn = fe ? `<button class="primary bt-end" onclick="nextTurn()" title="End its turn${sp ? ' (Space)' : ''}"${sp}>End its turn ▶</button>` : isMemberId(cur)
      ? `<button class="primary bt-end" onclick="Battle.endTurn()" ${memberById(cur)?.control === 'auto' ? 'disabled' : ''} title="End turn${sp ? ' (Space)' : ''}"${sp}>End turn ▶</button>`
      : `<button class="primary bt-end" onclick="nextTurn()" title="Next${sp ? ' (Space)' : ''}"${sp}>Next ▶</button>`;
    const filters = fe ? '' : `<div class="bt-filters">${arranging ? `<button class="bt-filter active" onclick="Battle.arrange(false)">✔ Done arranging</button><span class="muted">Click a button to put it on your bar or take it off.</span>` : '<span class="muted bt-filter-name" id="btFilterName">Show</span>' + filterTabs(B.filter, k => `Battle.setFilter('${k}')`) + (B.filter === 'custom' ? `<button class="bt-filter" onclick="Battle.arrange(true)" title="Pick and order the buttons of your own bar">✎ Arrange</button>` : '')}</div>`;
    return `${hud}<div class="bt-hotrow">${activeBox}<div class="bt-hot">${order}<div class="bt-bar${rows === 3 ? ' rows3' : ''}">${bar}</div>${filters}</div>${endBtn}</div>`;
  }
  // The filter chips are tabs (UI-05, A11Y-10): one tab stop, the arrow keys pick (js/utils.js ariaTabsKeys)
  function filterTabs(cur, click) {
    return `<span role="tablist" class="bt-filter-tabs" aria-labelledby="btFilterName" onkeydown="Battle.filterKeys(event)">${FILTERS.map(([k, l]) => `<button role="tab" class="bt-filter ${cur === k ? 'active' : ''}" data-filter="${k}" aria-selected="${cur === k}" tabindex="${cur === k ? 0 : -1}" onclick="${click(k)}">${l}</button>`).join('')}</span>`;
  }
  // a pick redraws the bar: the focus goes to the new copy of the picked tab
  B.filterKeys = ev => ariaTabsKeys(ev, t => { const k = t.dataset.filter, bar = t.closest('#btBottom, #actionsBar'); t.click();
    requestAnimationFrame(() => { const n = bar && bar.querySelector(`[role="tab"][data-filter="${k}"]`); if (n) n.focus(); }); });
  // Who your attacks go at: "🎯 Target: Night Hag" beside the bar (empty with no living target)
  function targetNowHTML() {
    const tg = S.combat.active ? currentTarget() : null;
    return tg ? `<div class="bt-target-now" title="Your attacks and spells go at ${esc(tg.name)}. Click another foe's card or token to change it ([ and ] cycle).">🎯 Target: <strong>${esc(tg.name)}</strong></div>` : '';
  }
  // One bar button (the combat bar and the Play screen's bar).
  // Its name says what it costs and why it is greyed out ("Cure Wounds, Action, unavailable: Action already used this turn"):
  // aria-disabled, not disabled, so a greyed-out button stays focusable and its reason reachable (UI-05). Still clickable: the click says why not.
  function barButton(x, arranging, pinned) {
    const key = x.key && shortcutsOn() ? x.key : '', cost = x.cost === 'passive' ? 'Passive' : COST_LABEL[x.cost === 'attack' ? 'action' : x.cost] || '';
    // WCAG 2.5.3: the name starts with the words on the button (name, detail, uses left), then what it costs and its state
    const label = [x.name, x.sub, (x.pips || '').replace(/<[^>]*>/g, ''), cost, x.why ? `unavailable: ${x.why}` : x.spent ? 'none left' : x.on ? 'on' : x.armed ? 'ready, pick a target' : ''].filter(Boolean).join(', ');
    return `<button class="bt-act ${x.armed ? 'armed' : ''} ${x.on ? 'on' : ''} ${x.spent ? 'spent' : ''} ${x.why ? 'blocked' : ''} ${x.info ? 'info' : ''} ${arranging && pinned.has(x.uid) ? 'pinned' : ''}" data-cost="${x.cost}" data-uid="${esc(x.uid)}" ${x.why ? `data-why="${esc(x.why)}"` : ''} ${x.slot ? `data-slot="${x.slot}"` : ''}
        ${arranging ? `onclick="Battle.pin(this.dataset.uid)" aria-pressed="${pinned.has(x.uid)}"` : x.run ? `onclick="${x.run}"${x.why ? ' aria-disabled="true"' : ''}` : 'aria-disabled="true"'} aria-label="${esc(label)}"${key ? ` aria-keyshortcuts="${key === '-' ? 'Minus' : key === '=' ? 'Equal' : key}"` : ''} aria-describedby="btDetail">
        ${key ? `<span class="bt-key" data-key="${esc(key)}" aria-hidden="true"></span>` : ''}<span class="bt-cost c-${x.cost}" title="${COST_LABEL[x.cost === 'attack' ? 'action' : x.cost] || ''}">${COST_MARK[x.cost === 'attack' ? 'action' : x.cost] || ''}</span>
        <span class="a-icon">${x.icon}</span><span class="a-name">${esc(x.name)}</span> ${x.sub ? `<span class="a-sub">${esc(x.sub)}</span>` : ''} ${x.pips || ''}
        ${x.why ? `<span class="bt-blockwhy">${esc(x.why)}</span>` : ''}</button>`;
  }
  // The base Play screen's bar (js/play.js renderActions): the combat bar's buttons, cost groups (Action | Bonus Action |
  // Reaction, then Free and movement), filters and detail boxes. A click rolls at once as it always did there (rollAttack,
  // castSpell: no picking a target first), there are no number keys, and the standard actions (Dash, Dodge...) show only in a fight.
  let playDetails = {};
  B.drawPlayBar = el => {
    if (!el) return;
    const fight = !!S.combat.active;
    const all = items().filter(x => fight || !/^(std|m):/.test(x.uid)).map(x => {
      if (/^w:/.test(x.uid)) return Object.assign({}, x, { run: `rollAttack(${x.uid.slice(2)})`, armed: false });
      if (/^s:/.test(x.uid)) { const s = S.spells.find(y => `s:${y.name}` === x.uid); return Object.assign({}, x, { run: s ? `castSpell(${s.id})` : x.run, armed: false }); }
      if (x.uid === 'spellAtk') return Object.assign({}, x, { run: 'rollSpellAttack()', armed: false });
      return x;
    });
    const f = B.filter, mineC = custom();
    let sections;
    if (f === 'custom') sections = [['custom', 'Custom', mineC.map(u => all.find(x => x.uid === u)).filter(Boolean)]].filter(g => g[2].length);
    else { const shown = all.filter(x => inFilter(x, f)); sections = GROUPS.map(([k, l, test]) => [k, l, shown.filter(x => test(x.cost))]).filter(g => g[2].length); }
    if (f !== 'custom' && sections.length) { const have = new Set(sections.map(g => g[0])); sections = GROUPS.filter(([k]) => have.has(k) || ['action', 'bonus', 'reaction'].includes(k)).map(([k, l]) => sections.find(g => g[0] === k) || [k, l, []]); }
    playDetails = {};
    const none = new Set();
    const bar = sections.map(([k, l, list]) => `<div class="bt-group g-${k} ${list.length ? '' : 'empty'}"><div class="bt-glabel">${l}</div><div class="bt-row">${list.length ? list.map(x => { playDetails[x.uid] = detailHTML(x); return barButton(x, false, none); }).join('') : `<span class="muted bt-none">${k === 'reaction' ? 'No reaction' : 'None'}</span>`}</div></div>`).join('')
      || `<span class="muted">${f === 'custom' ? 'Your own bar is empty: pick its buttons with ✎ Arrange in a fight.' : 'Nothing in this filter.'}</span>`;
    let slots = '';
    for (let i = 1; i <= 9; i++) { const sl = S.spellSlots[i]; if (sl && sl.max) slots += `<span class="slot-group" title="Level ${i} slots"><em>${i}</em>${Array.from({ length: sl.max }, (_, j) => `<i class="${j < sl.max - sl.used ? 'full' : ''}"></i>`).join('')}</span>`; }
    const extras = (window.Treasure ? Treasure.buttonHTML() : '') + (window.XP ? XP.chipHTML() : '');     // search the fallen (js/treasure.js), Experience Points (js/xp.js)
    const filters = `<div class="bt-filters"><span class="muted bt-filter-name" id="btFilterName">Show</span>${filterTabs(f, k => `Battle.setFilter('${k}');renderActions()`)}${slots ? `<span class="slot-line">${slots}</span>` : ''}</div>`;
    setHTML(el, `${filters}${fight ? targetNowHTML() : ''}${S.weapons.length ? '' : '<div class="muted">Add weapons on the Character tab.</div>'}<div class="bt-bar">${bar}</div>${extras ? `<div class="action-row play-extras">${extras}</div>` : ''}`);
    if (detFor && !detFor.isConnected) hideDetail();
  };
  // class resources left (Sorcery Points, Channel Divinity, Second Wind...), above the bar next to the spell slots
  function resources() {
    const list = S.trackers.filter(t => t.max > 0 && !t.toggleEffects);
    return list.length ? `<div class="bt-res-line">${list.map(t => `<span class="bt-res ${t.used >= t.max ? 'out' : ''}" title="${esc(t.name)}: ${t.max - t.used} of ${t.max} left">${esc(t.name.replace(/^Feat:\s*/, ''))} <b>${t.max - t.used}/${t.max}</b></span>`).join('')}</div>` : '';
  }
  B.endTurn = () => { if (!S.combat.active) return; B.armed = null; nextTurn(); };

  function helpCard() {
    const rows = [['1 … 0, −, =', 'Use the hotbar slot with that number'], ['Click a card', 'Fire the armed attack at it (or target it)'], ['Enter', 'Fire at the current target'], ['[ and ]', 'Previous / next target'], ['Tab / Shift+Tab', 'Move the focus, as on any page (when a button has keyboard focus, Space and Enter press it and the letter / number keys wait)'],
      ['Esc or right-click', 'Cancel the armed attack'], ['Space', 'End turn / next'], ['B', 'Put the focus on the action bar: Tab or ← → walk it, the box above shows the details'], ['Arrow keys', 'Move your token on the grid map (Home, PgUp, End, PgDn: diagonally)'], ['F1 … F4', 'Show party member 1 to 4'], ['D', 'DM Mode drawer'], ['?', 'This help']];
    return `<div class="bt-help" onclick="Battle.help=false;Battle.render()"><div class="bt-help-card"><strong>Keyboard</strong>${shortcutsOn() ? '' : '<p class="muted">One-key shortcuts are off (DM tools ⚙️ settings: Keyboard shortcuts). Tab, Enter, Esc and the arrow keys still work.</p>'}<table>${rows.map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table><div class="muted">Click anywhere to close.</div></div></div>`;
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', ev => {
    if (!B.on) return;
    const t = ev.target; const typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if ($('modalOverlay') && $('modalOverlay').style.display === 'flex') return;
    if (!$('tab-play').classList.contains('active')) return;
    const k = ev.key;
    if (k === 'Escape' && B.arranging) { B.arranging = false; render(); ev.stopImmediatePropagation(); return; }
    const inBar = !!barBtn(document.activeElement) && barKb;   // keyboard focus only: after a click, the arrows still move the token
    if (k === 'Tab') return;                                              // Tab always moves the focus (A11Y-02): [ and ] change the target
    if (inBar && (k === ' ' || k === 'Enter')) return;                    // Space / Enter press the bar button that has keyboard focus
    // Anything else reached by keyboard (not a click): Tab moves on, Space / Enter press the control, never end the turn or cycle targets
    const kbFocus = t && t.matches && t !== document.body && !barBtn(t) && focusKb;
    // ...and letter / number shortcuts (1 … =, B, ?) wait until the focus is off that control, as Space does
    if (kbFocus && (k.length === 1 || k === 'Enter') && t.matches('button, a[href], summary, [role="button"], [role="checkbox"], [role="tab"]')) return;
    if (inBar && (k === 'ArrowLeft' || k === 'ArrowRight')) {
      const bs = [...document.querySelectorAll('#btBottom .bt-act[data-uid]')], i = bs.indexOf(barBtn(document.activeElement)), n = bs[i + (k === 'ArrowRight' ? 1 : -1)];
      if (n) n.focus(); ev.preventDefault(); ev.stopImmediatePropagation(); return;
    }
    if (!shortcutsOn() && k !== 'Escape') return;                         // one-key shortcuts turned off in Solo settings (A11Y-08); the arrow keys still walk the bar and move on the map
    if (k === 'b' || k === 'B') { ev.preventDefault(); B.focusBar(); return; }
    if (k === 'Escape' && (B.armed || B.help || foeArmed())) { B.armed = null; B.foeArmed = null; B.help = false; render(); ev.stopImmediatePropagation(); return; }
    if (k === '?') { B.help = !B.help; render(); ev.preventDefault(); return; }
    if (/^F[1-4]$/.test(k)) { const m = P.members[parseInt(k.slice(1)) - 1]; if (m) { ev.preventDefault(); switchMember(m.id); } return; }
    if (k === ' ') { ev.preventDefault(); if (currentId() !== null && aiBusy(currentId())) return; if (isMemberId(currentId())) { if (memberById(currentId())?.control !== 'auto') B.endTurn(); } else nextTurn(); return; }
    if (k === '[' || k === ']') { ev.preventDefault(); B.cycleTarget(k === ']' ? 1 : -1); return; }   // Tab is left to move the focus (A11Y-02)
    if (k === 'Enter' && B.armed && B.armed.kind === 'spell') { ev.preventDefault(); if (B.armed.picked.length) B.castPicked(); else { const tg = B.armed.who === 'foes' ? currentTarget() : null; if (tg) B.pick(tg.id); } return; }
    if (k === 'Enter' && B.armed) { ev.preventDefault(); const tg = currentTarget(); if (tg) B.fire(tg.id); return; }
    const i = KEYS.indexOf(k);
    if (i >= 0 && keyed[i] && !B.arranging) { ev.preventDefault(); (new Function(keyed[i]))(); }
  }, true);

  // ---------- start ----------
  // An attack or ability used by hand on a monster's own turn: Let the AI decide is then off for that turn (no second turn's worth).
  // It counts as acted when the click logged something other than a refusal (🚫 / ⚠️).
  const logN = () => ($('log') ? $('log').children.length : 0);
  function markActed(id, n0) {
    try {
      const cur = S.combat.active && S.combat.order[S.combat.turn]; if (!cur || String(cur.id) !== String(id) || isMemberId(cur.id)) return;
      const lines = $('log') ? [...$('log').children].slice(n0).map(x => x.textContent.trim()) : [];
      if (lines.some(t => t && !/^(🚫|⚠️)/.test(t))) B.foeActed = turnKey(cur.id);
    } catch (x) { /* only a marker */ }
  }
  if (typeof window.enemyAttack === 'function') { const ea = window.enemyAttack; window.enemyAttack = function (id) { const n0 = logN(), r = ea.apply(this, arguments); markActed(id, n0); return r; }; }
  function start() {
    if (window.Monsters && typeof Monsters.firePick === 'function' && !Monsters.firePick.marksActed) { const fp = Monsters.firePick; Monsters.firePick = function () { const id = Monsters.picking && Monsters.picking.eid, n0 = logN(), r = fp.apply(this, arguments); if (id !== undefined && id !== null) markActed(id, n0); return r; }; Monsters.firePick.marksActed = true; }
    [[window.Monsters, 'click'], [window.Hide, 'search'], [window.Grapple, 'escape']].forEach(([o, k]) => {
      if (!o || typeof o[k] !== 'function' || o[k].marksActed) return;
      const f = o[k]; o[k] = function (id) { const n0 = logN(), r = f.apply(this, arguments); markActed(id, n0); return r; }; o[k].marksActed = true;
    });
    // A fight started from the keyboard (or a screen reader) puts the focus on the hotbar's first button that can be used now
    // (UI-05, A11Y-02), so the player starts in the right place. Started with the mouse, the focus is left alone.
    if (typeof window.startCombat === 'function' && !window.startCombat.focusesBar) {
      const sc = window.startCombat;
      window.startCombat = function () { const was = !!(S.combat && S.combat.active), kb = Date.now() - pointerAt > 500, r = sc.apply(this, arguments);
        if (!was && kb && S.combat && S.combat.active) B.focusNext = { kb }; return r; };
      window.startCombat.focusesBar = true;
    }
    bindTurn(); render();
    // the bar's row count follows the window's width (draw: two rows or three)
    let rz = null; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.combat && S.combat.active) render(); }, 150); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else setTimeout(start, 0);
})();
