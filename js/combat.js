// =====================================================================
// COMBAT: weapons & attacks, enemies, turn order, conditions (set
// automatically by events), death saves, HP changes.
// =====================================================================

// --- RESTRICTIONS: what conditions stop a creature from doing (shared SRD rules, engine/rules.js) ---
const hasRestrictionRules = () => typeof SRDEngine !== 'undefined' && SRDEngine.rules && SRDEngine.rules.restrictions;
function restrictionsFor(c) {
  return hasRestrictionRules() ? SRDEngine.rules.restrictions(c) : { blocked: {}, notes: [], cantAttack: [], cantApproach: [], autoFailSaves: [], speed: c.speed };
}
// The character on screen.
function pcRestrictions() {
  return restrictionsFor({ conditions: rulesConds(S.conditions), exhaustion: parseInt(S.exhaustion) || 0, hp: parseInt($('charHP').value) || 0,
    dead: (S.deathSaves.failures || 0) >= 3, stable: (S.deathSaves.successes || 0) >= 3, speed: sheetRulesSpeed() });
}
// The Speed box, judged as a foe's Speed is (foeRulesSpeed): "0ft" is Speed 0 (it was read as 30), "0ft, fly 40" moves on its Fly
// Speed, "0ft, swim 60" (a Beast form) swims in a fight underwater. An empty or unreadable box: 30 ft.
// A hero who can't walk (the box says 0) also has, as if typed in the box: the Fly Speed or true Swim Speed of a magic item worn
// (a Broom of Flying ridden, a Ring of Swimming: js/itemfx.js). Winged Boots give a Fly Speed equal to the walking Speed: 0.
function boxSpeeds(text, d) {   // d: whose items (the sheet's data; nothing: the character on screen)
  const s = SRDEngine.rules.sheetSpeed(text); if (s.walk || !(window.ItemFX && ItemFX.speeds)) return s;
  const it = ItemFX.speeds(null, { walk: 0, fly: s.fly || 0, swim: s.swim || 0 }, true, d || S);
  if (it.fly) s.fly = it.fly; if (it.swim) s.swim = it.swim;
  return s;
}
// ... as text for the feature profile (js/features-ui.js shape): the box itself unless an item changed it
function boxSpeedText(text, d) {
  const t = SRDEngine.rules.sheetSpeed(text); if (t.walk) return text;
  const s = boxSpeeds(text, d); return (s.fly || 0) === (t.fly || 0) && (s.swim || 0) === (t.swim || 0) ? text : `0ft${s.fly ? `, fly ${s.fly}` : ''}${s.swim ? `, swim ${s.swim}` : ''}`;
}
// ... and with the Fly Speed a spell or a Beast form gives a hero who has none (the Fly spell on a Speed of 0: it flies 60 ft).
// id: a party member (js/chase.js); nobody: the character on screen.
function sheetSpeeds(id) {
  const act = id === undefined || String(id) === String(P.activeId), m = act ? null : memberById(id), d = act ? S : (m && m.data) || {};
  const s = boxSpeeds(act ? $('charSpeed').value : d.speed, d);
  if (!s.walk && !s.fly && window.Terrain && Terrain.foldedFly) { const f = Terrain.foldedFly(String(act ? P.activeId : id)); if (f) s.fly = f; }
  return s;
}
function sheetRulesSpeed(id) { return foeRulesSpeed({ speed: sheetSpeeds(id) }); }
// What the hero's Speed is built on (engine/features.js: features and effects add to it): the walking Speed in the Speed box, or the
// Fly Speed when the box says it can't walk. "0ft" is 0, not 30 ft.
function sheetBaseSpeed(id) { const s = sheetSpeeds(id); return s.walk || s.fly || 0; }
// A foe's Speed kept as text ("0 ft", "30 ft., fly 60 ft.") as the speeds of a stat block. "0 ft" is a walking Speed of 0, not 30 ft.
function foeSpeedObj(s) {
  if (s === undefined || s === null || s === '' || typeof s === 'object') return s;
  const t = String(s).replace(/^\s*speed\s*:?\s*/i, ''), w = parseInt(t), n = k => { const m = new RegExp(k + '\\s*:?\\s*(\\d+)', 'i').exec(t); return m ? parseInt(m[1]) || 0 : 0; };
  const o = { walk: isNaN(w) ? (n('fly') ? 0 : 30) : Math.max(0, w), fly: n('fly'), climb: n('climb'), swim: n('swim'), burrow: n('burrow') };
  if (/hover/i.test(t)) o.hover = true;
  return o;
}
// The Speed the rules judge a foe by (engine/rules.js: at Speed 0 it can't move): its walking Speed; with a walking Speed of 0 its
// Fly Speed, or its Swim Speed in a fight underwater (js/situations.js). No walking Speed written: 30 ft. js/range.js foeSpeed moves it.
function foeRulesSpeed(e) {
  const s = foeSpeedObj(e.speed), n = v => parseInt(v) || 0; if (!s || typeof s !== 'object' || s.walk === undefined || s.walk === null) return 30;
  return n(s.walk) || n(s.fly) || (window.Situations && Situations.underwater() ? n(s.swim) : 0);
}
// A foe's Dodge (the Solo DM's AI, solo/dm.js): an effect on the foe until its next turn starts or the fight ends. The rules read it
// as they read a hero's (engine/rules.js): attacks against it have Disadvantage and it has Advantage on Dexterity saves, and it
// gives nothing while the foe is Incapacitated or at Speed 0 (foeDodgeLost, for the saves the engine doesn't roll).
function foeDodge(e) { if (S.combat.active) e.effects = (e.effects || []).filter(x => !x.dodge).concat({ name: 'Dodge', dodge: true, mods: { attackersDis: true, advSaves: ['dex'] } }); }
function foeDodgeEnd(e) { if ((e.effects || []).some(x => x.dodge)) e.effects = e.effects.filter(x => !x.dodge); }
function foeDodgeLost(e) { const r = restrictionsFor({ conditions: rulesConds(e.conditions || {}), speed: foeRulesSpeed(e) }); return !!r.blocked.action || !(r.speed > 0); }
function enemyRestrictions(e) { return restrictionsFor({ conditions: rulesConds(e.conditions || {}), hp: e.hp, dead: e.hp <= 0, speed: foeRulesSpeed(e) }); }
function blockReason(r, kinds) { for (const k of kinds) if (r.blocked[k]) return r.blocked[k]; return null; }
function canAttackTarget(r, targetId) { return !(r.cantAttack || []).some(s => String(s) === String(targetId)); }
// Why r can't attack this target (null: it can). cantAttackWhy[id] names the cause; with none it is a charm (engine/rules.js).
function cantAttackWhy(r, targetId) { return canAttackTarget(r, targetId) ? null : (r.cantAttackWhy || {})[targetId] || `charmed by ${sourceName(targetId)}`; }
function sourceName(id) {
  if (isMemberId(id)) { const m = memberById(id); return m ? memberName(m) : 'someone'; }
  return S.enemies.find(e => String(e.id) === String(id))?.name || 'someone';
}
// Why the character on screen can't attack the current target right now (or null).
function pcAttackBlock(targetId = S.targetId, kinds = ['attack', 'action']) {
  const r = pcRestrictions();
  const why = blockReason(r, kinds);
  if (why) return why;
  if (targetId && !canAttackTarget(r, targetId)) return `${cantAttackWhy(r, targetId)}: can't attack them`;
  return null;
}

function standUp(auto = false) {
  const r = pcRestrictions();
  if (!isOn(S.conditions.prone)) return;
  if (r.blocked.standUp) { logMsg(`🚫 Can't stand up: ${r.blocked.standUp}.`); return; }
  delete S.conditions.prone;
  const who = $('charName').value || 'You';
  logMsg(`🧍 ${auto ? '🤖 ' : ''}${who} ${verbFor(who, 'stands')} up (uses half ${pron(who, 'your', 'their')} Speed).`);
  renderConditions(); renderPlay(); saveData();
}

// Conditions that come from a specific creature: ask who, so "can't attack the charmer" etc. work.
const SOURCED_CONDS = ['charmed', 'frightened', 'grappled', 'attached'];
function pickSource(cond, options) {
  return new Promise(resolve => {
    if (!options.length) { resolve('manual'); return; }
    openModal(`${cap(cond)} by whom?`, `<p class="muted" style="margin-bottom:10px;">${cond === 'charmed' ? "A charmed creature can't attack its charmer." : cond === 'frightened' ? "A frightened creature can't move closer to the source and has Disadvantage while it can see it." : 'A grappled creature has Disadvantage on attacks against anyone except the grappler.'}</p>` +
      options.map((o, i) => `<button class="modal-choice-btn" data-i="${i}"><strong>${esc(o.name)}</strong></button>`).join('') +
      `<button class="modal-skip" data-i="-1">Someone not on the table</button>`, () => resolve('manual'));
    document.querySelectorAll('#modalContent button').forEach(b => b.onclick = () => { closeModal(); const i = parseInt(b.dataset.i); resolve(i >= 0 ? options[i].id : 'manual'); });
  });
}
async function addPlayerCondition(name) {
  if (!name) return;
  if (name === '__exh') { changeExhaustion(1); return; }
  const src = SOURCED_CONDS.includes(name) ? await pickSource(name, S.enemies.filter(e => e.hp > 0).map(e => ({ id: e.id, name: e.name }))) : 'manual';
  setCondition(name, true, src);
}
async function addEnemyCondition(id, name) {
  if (!name) return;
  const src = SOURCED_CONDS.includes(name) ? await pickSource(name, P.members.map(m => ({ id: m.id, name: memberName(m) }))) : 'manual';
  setEnemyCondition(id, name, true, src);
}

// --- CONDITIONS ---
// S.conditions[name] = { source, rounds }  (rounds = null means until removed)
function setCondition(name, on, source = 'manual', rounds = null, silent = false) {
  if (on && window.FX && FX.immuneTo(name)) { if (!silent) logMsg(`🛡️ ${$('charName').value || 'You'} can't be ${cap(name)} (${name === 'poisoned' && isOn(S.conditions.petrified) ? 'Petrified' : 'a feature'} gives immunity).`); return; }
  const had = isOn(S.conditions[name]);
  if (on) S.conditions[name] = { source, rounds };
  else delete S.conditions[name];
  if (on && name === 'unconscious' && window.Monsters) Monsters.fallProne(source);
  const srcLabel = isMemberId(source) || S.enemies.some(e => String(e.id) === String(source)) ? sourceName(source) : source;
  const who = $('charName').value || 'You';   // the sheet's own name: with a party, "You" doesn't say which member
  if (!silent && had !== on) logMsg(on ? `⚠️ **${who} ${verbFor(who, 'is')} ${cap(name)}**${source !== 'manual' ? ` (${srcLabel})` : ''}` : `✅ ${who} ${verbFor(who, 'is')} no longer ${cap(name)}.`);
  renderConditions(); renderPlay(); saveData();
  if (!on && had && window.Monsters) Monsters.sweep();   // conditions that came with this one (Restrained while Grappled) end with it
}

// A foe that falls Unconscious is Prone too, and stays Prone after waking until it stands up (Monsters.fallProne is the hero's).
function foeProne(e, source) { if (!isOn(e.conditions.prone) && !(window.Situations && Situations.condImmune(e, 'prone'))) e.conditions.prone = { source }; }
function setEnemyCondition(id, name, on, source = 'manual') {
  const e = S.enemies.find(x => x.id === id); if (!e || !name) return;
  if (on && window.Situations && Situations.condImmune(e, name)) { logMsg(`🛡️ ${e.name} is immune to the ${cap(name)} condition.`); renderEnemies(); return false; }
  e.conditions = e.conditions || {};
  if (on) e.conditions[name] = { source }; else delete e.conditions[name];
  if (on && name === 'unconscious') foeProne(e, source);
  logMsg(on ? `🎯 ${e.name} is **${cap(name)}**.` : `${e.name} is no longer ${cap(name)}.`);
  renderEnemies(); saveData(); return true;
}

function changeExhaustion(delta) {
  S.exhaustion = Math.max(0, Math.min(6, S.exhaustion + delta));
  renderConditions(); renderPlay();
  logMsg(S.exhaustion >= 6 ? '☠️ **Exhaustion 6: you die.**' : `😩 **Exhaustion ${S.exhaustion}**${S.exhaustion ? ` (d20 Tests -${2 * S.exhaustion}, Speed -${5 * S.exhaustion}ft)` : ' (recovered)'}`);
  if (S.exhaustion >= 6 && delta > 0 && (S.deathSaves.failures || 0) < 3) {      // dead: 0 HP and three failures, as massive damage (damagePlayer)
    $('charHP').value = 0; S.deathSaves = { successes: 0, failures: 3 }; hpChanged(); renderPlay();
  }
}

// Chips for conditions, plus a small picker to add one by hand.
function conditionChipsHTML(conds, removeCall, addCall, exhaustion = null) {
  const chip = (k, c, remove) => {
    const raw = typeof c === 'object' ? c.source : '';
    const src = raw && raw !== 'manual' && (isMemberId(raw) || S.enemies.some(e => String(e.id) === String(raw))) ? sourceName(raw) : raw;
    const rounds = typeof c === 'object' && c.rounds ? ` · ${c.rounds} rd` : '';
    const by = SOURCED_CONDS.includes(k) && src && src !== 'manual' && src !== '0 HP' ? ` (${esc(src)})` : '';
    return `<span class="chip chip-bad" title="${esc(src ? 'From: ' + src : '')}">${cap(k)}${by}${rounds}<button onclick="${remove}" title="Remove" aria-label="Remove">✕</button></span>`;
  };
  // several creatures attached (a swarm of stirges, js/monsters.js): a chip for each, and its ✕ lets only that one go
  const chips = activeConds(conds).flatMap(k => { const c = conds[k];
    return k === 'attached' && c && c.more && c.more.length && window.Monsters && Monsters.letGo ? [c, ...c.more].map(x => chip(k, x, esc(`Monsters.letGo(${JSON.stringify(String(x.source))})`))) : [chip(k, c, removeCall(k))]; });
  if (exhaustion) chips.push(`<span class="chip chip-bad" title="d20 Tests -${2 * exhaustion}">Exhaustion ${exhaustion}<button onclick="changeExhaustion(-1)" title="Lower by 1">−</button></span>`);
  const options = CONDITIONS.filter(k => !isOn(conds[k])).map(k => `<option value="${k}">${cap(k)}</option>`).join('');
  const exhOpt = exhaustion !== null ? '<option value="__exh">Exhaustion +1</option>' : '';
  return `<div class="chips">${chips.join('')}<select class="chip-add" title="Add a condition by hand" aria-label="Add a condition" onchange="${addCall}; this.value=''"><option value="">+ condition</option>${options}${exhOpt}</select></div>`;
}

function renderConditions() {
  const el = $('playerConditions'); if (!el) return;
  el.innerHTML = conditionChipsHTML(S.conditions, k => `setCondition('${k}', false)`,
    `addPlayerCondition(this.value)`, S.exhaustion);
}

// --- HP ---
// A summoned or owned creature (js/summons.js) goes away at 0 HP: no dying, no death saves, no "you die" line.
const summonSheet = () => { const m = typeof memberById === 'function' && typeof P !== 'undefined' ? memberById(P.activeId) : null; return !!(m && m.summon); };
// Called whenever HP changes. Dropping to 0 knocks you out; healing wakes you up.
function hpChanged(silent = false) {
  const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0;
  const ko = S.conditions.unconscious, who = $('charName').value || 'You';
  if (hp <= 0 && max > 0 && !isOn(ko)) {
    S.conditions.unconscious = { source: '0 HP' };
    S.conditions.prone = S.conditions.prone || { source: '0 HP' };
    if (!silent && !summonSheet() && ((S.deathSaves || {}).failures || 0) < 3) logMsg(`💀 **${who} ${verbFor(who, 'drops')} to 0 HP** and ${verbFor(who, 'falls')} Unconscious and Prone. Roll death saves on ${pron(who, 'your', 'their')} turns.`);
  } else if (hp > 0 && isOn(ko) && ko.source === '0 HP') {
    delete S.conditions.unconscious;
    S.deathSaves = { successes: 0, failures: 0 };
    if (!silent) logMsg(`😮‍💨 **${who} ${verbFor(who, 'regains')} consciousness** (still Prone until ${pron(who, 'you', 'they')} stand up).`);
  }
  renderConditions(); renderDeathSaves(); renderPlay(); saveData();
}

function applyHPChange(sign) {
  const amt = parseInt($('hpDelta').value) || 0; if (!amt) return;
  $('hpDelta').value = '';
  if (sign > 0) { const healed = healHP(amt); logMsg(`💚 Healed **${healed}** HP (${$('charHP').value}/${$('charMaxHP').value}).`); hpChanged(); }
  else damagePlayer(amt);
}

// Damage to you: Temp HP first, death save failure if already at 0, then knock-out handling.
function damagePlayer(amt, source = '', crit = false) {
  let dmg = amt, temp = parseInt($('charTempHP').value) || 0;
  const absorbed = Math.min(temp, dmg); temp -= absorbed; dmg -= absorbed;
  $('charTempHP').value = temp;
  const before = parseInt($('charHP').value) || 0;
  const max = parseInt($('charMaxHP').value) || 0;
  let hp = Math.max(0, before - dmg);
  // Relentless Endurance, Relentless Rage... (not against massive damage)
  const kept = window.FX && hp === 0 && before > 0 && !(max > 0 && dmg - before >= max) ? FX.dropToZero() : 0;
  if (kept) hp = kept;
  const ward = !kept && hp === 0 && before > 0 && window.SpellFX ? SpellFX.dropToZero() : 0;     // Death Ward (js/spellfx.js)
  if (ward) hp = ward;
  $('charHP').value = hp;
  const victim = $('charName').value || 'You';
  let msg = `🩸 ${victim} ${victim === 'You' ? 'take' : 'takes'} **${amt}** damage${source ? ` from ${source}` : ''}${absorbed ? ` (${absorbed} absorbed by Temp HP)` : ''}. HP ${hp}/${$('charMaxHP').value}.`;
  if (kept) msg += `\n✨ A feature keeps you up at **${kept} HP** instead of 0.`;
  if (before === 0 && dmg > 0) {
    if ((S.deathSaves.successes || 0) >= 3) { S.deathSaves.successes = 0; msg += '\nNo longer **Stable**: death saves start again.'; }
    S.deathSaves.failures = Math.min(3, S.deathSaves.failures + (crit ? 2 : 1));
    msg += crit ? '\nCritical hit at 0 HP: **two death save failures.**' : '\nDamage at 0 HP: **one death save failure.**';
    if (max > 0 && dmg >= max) { S.deathSaves.failures = 3; msg += `\nThe damage equals or exceeds ${pron(victim, 'your', 'their')} Max HP: **${victim} ${verbFor(victim, 'dies')}.** ☠️`; }   // SRD 5.2.1 Damage at 0 Hit Points
    else if (S.deathSaves.failures >= 3) msg += '\n**Three failures: you die.** ☠️';
  } else if (before > 0 && hp === 0 && dmg - before >= max && max > 0) {
    if (!summonSheet()) msg += '\n**Massive damage:** the leftover damage equals your Max HP. **You die instantly.** ☠️';
    S.deathSaves = { successes: 0, failures: 3 };      // dead outright: no dying, no death saves (hpChanged stays quiet)
  }
  logMsg(msg);
  if (amt > 0 && window.Monsters && Monsters.hurt) Monsters.hurt();   // before hpChanged, so a sleeper dropped to 0 HP is Unconscious from 0 HP
  hpChanged();
  const re = S.trackers.find(t => t.name === 'Relentless Endurance');
  if (!window.FX && hp === 0 && before > 0 && re && re.used < re.max) logMsg('💡 You can use **Relentless Endurance** (Features bar) to drop to 1 HP instead.');
}

// --- SRD MONSTERS (from the engine files, if present) ---
const hasEngine = () => typeof window.SRDEngine !== 'undefined' && window.SRDEngine.MONSTERS;
function monsterSlugByName(name) {
  if (!hasEngine() || !name) return null;
  const n = name.trim().toLowerCase();
  return Object.keys(SRDEngine.MONSTERS).find(k => SRDEngine.MONSTERS[k].name.toLowerCase() === n) || null;
}
function populateMonsterList() {
  if (!hasEngine() || !$('monsterList')) return;
  $('monsterList').innerHTML = SRDEngine.findMonsters('').map(m => `<option value="${esc(m.name)}">CR ${esc(m.cr)} · ${esc(m.type)}</option>`).join('');
}
function onEnemyNameInput() {
  const slug = monsterSlugByName($('newEnemyName').value);
  const info = $('monsterInfo');
  if (!slug) { info.textContent = ''; return; }
  const m = SRDEngine.MONSTERS[slug];
  $('newEnemyHP').value = m.hp; $('newEnemyAC').value = m.ac;
  $('newEnemyInit').value = m.initBonus ?? scoreMod(m.abilities.dex);
  info.innerHTML = `<strong>${esc(m.name)}</strong>: CR ${esc(m.cr)}, ${esc(m.size)} ${esc(m.type)}. Attacks: ${(m.actions || []).filter(a => a.toHit !== undefined).map(a => `${esc(a.name)} ${a.autoHit ? '(hits automatically)' : `+${a.toHit}`}`).join(', ') || 'none'}.`;
}

// A monster attacks you: to-hit vs your AC, conditions on both sides, damage applied to you.
function enemyAttack(id, idx, targetMemberId = null) {
  const e = S.enemies.find(x => x.id === id); const a = e?.attacks?.[idx]; if (!a) return;
  if (e.hp <= 0) return;
  const tsel = $(`etgt-${id}`);
  const tid = targetMemberId || (tsel && tsel.value) || P.activeId;
  const er = enemyRestrictions(e);
  const eWhy = blockReason(er, ['attack', 'action']) || cantAttackWhy(er, tid);
  if (eWhy) { logMsg(`🚫 ${e.name} can't attack: ${eWhy}.`); return; }
  // its action economy on its own turn: one Attack action, its Multiattack's count (js/monsters.js)
  const aWhy = window.Monsters && Monsters.attackWhy ? Monsters.attackWhy(e, a, tid) : null;      // tid: an attack that holds a hero is for that hero only
  if (aWhy) { logMsg(`🚫 ${e.name} can't attack: ${aWhy}.`); return; }
  if (window.Monsters && Monsters.spendAttack) Monsters.spendAttack(e, a);
  if (tid !== P.activeId) switchMember(tid);          // show the character being attacked
  const ranged = window.Range && Range.foeCtx ? !!Range.foeCtx(e, a).ranged : a.kind === 'ranged';   // a Spear thrown from beyond its reach is a ranged attack
  // Same SRD rules as your own rolls (engine/rules.js): the monster is the attacker, you are the target.
  const reckless = S.trackers.some(t => t.isToggledOn && t.name === 'Reckless Attack');
  // Your features: Dodge / Patient Defense, Multiattack Defense, Sap, Elusive (js/features-ui.js)
  const fxd = window.FX ? FX.defenseReasons(e) : { adv: [], dis: [], noAdv: false };
  const ifx = window.ItemFX ? ItemFX.defense(e, a, ranged) : null;     // Cloak of Displacement, Arrow-Catching Shield, Adamantine Armor (js/itemfx.js)
  if (ifx) fxd.dis = fxd.dis.concat(ifx.dis);
  const uw = window.Situations ? Situations.foeAttack(e, a, ranged) : null;    // underwater (js/situations.js)
  if (uw) fxd.dis = fxd.dis.concat(uw.dis);
  const mx = window.Monsters && Monsters.attackMods ? Monsters.attackMods(e, a, P.activeId) : { adv: [], dis: [] };   // Pack Tactics, Bloodied Fury, sunlight (js/monsters.js)
  const m = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: rulesConds(e.conditions), effects: effectsForRules(e.effects), ...(window.Light ? Light.of(e) : {}) },
    { target: { id: P.activeId, conditions: rulesConds(S.conditions), effects: effectsForRules(S.effects), ...(window.Light ? Light.of(P.activeId) : {}) }, ranged, within5: !ranged, ...(window.Range ? Range.foeCtx(e, a) : {}), reasons: [...(reckless ? ['your Reckless Attack'] : []), ...fxd.adv, ...mx.adv], dis: fxd.dis.concat(mx.dis).length ? fxd.dis.concat(mx.dis).join(', ') : false });
  // Warding Flare: a party member's Reaction gives this roll Disadvantage (js/reactions.js); not on an automatic hit, nor on a roll that already has it
  const sure0 = !!(window.Monsters && Monsters.autoHit && Monsters.autoHit(e, a));
  const wf = !sure0 && !m.dis.length && window.Reactions && Reactions.beforeAttack ? Reactions.beforeAttack({ foe: e, attack: a }) : null;
  if (wf) { m.dis.push(wf.dis); logMsg(wf.line); }
  const adv = m.adv.length > 0 && !fxd.noAdv, dis = m.dis.length > 0;
  const r1 = die(20), r2 = die(20);
  let roll = r1, raw = `(${r1})`, note = '';
  if (adv && !dis) { roll = Math.max(r1, r2); raw = `[${r1},${r2}]`; note = `Advantage: ${m.adv.join(', ')}`; }
  else if (dis && !adv) { roll = Math.min(r1, r2); raw = `[${r1},${r2}]`; note = `Disadvantage: ${m.dis.join(', ')}`; }
  else if (adv && dis) note = `Advantage (${m.adv.join(', ')}) and disadvantage (${m.dis.join(', ')}) cancel out`;
  if (fxd.noAdv && m.adv.length) note = (note ? note + '; ' : '') + `no Advantage against you (${fxd.noAdv})`;
  const eDice = effectDice('attack', e.effects);                        // Bane on the monster (-1d4)
  const coverAC = m.coverAC || 0;                                       // Half or Three-Quarters Cover (js/terrain.js)
  const acNow = () => (window.FX ? FX.ac() : (parseInt($('charAC').value) || 10)) + coverAC + (ifx ? ifx.ac : 0);
  const total = roll + a.toHit + eDice.total; let ac = acNow();
  const sure = !!(window.Monsters && Monsters.autoHit && Monsters.autoHit(e, a));   // "automatic hit" (a Marut's Unerring Slam): no attack roll, so no natural 20 and no Shield
  let hit = sure || roll === 20 || (roll !== 1 && total >= ac);
  if (uw && uw.miss) { hit = false; note = (note ? note + '; ' : '') + uw.miss; }
  // The Shield spell as a Reaction (js/reactions.js): asked of a Player character, automatic for an Auto ally.
  if (hit && !sure && roll !== 20 && window.Reactions && Reactions.onHit) { const sh = Reactions.onHit({ foe: e, attack: a, total, ac, roll }); if (sh) { ac = acNow(); hit = total >= ac; logMsg(sh.line); if (sh.after) sh.after(hit); } }   // after: a bonus against this one attack is taken off again (Glorious Defense)
  let crit = roll === 20 && !sure;
  if (hit && m.autoCrit) crit = true;
  if (crit && ifx && ifx.noCrit) { crit = false; note = (note ? note + '; ' : '') + `${ifx.noCrit}: the Critical Hit is a normal hit`; }
  const lines = [`👹 **${e.name}: ${a.name}** → ${$('charName').value || 'you'}`, sure ? `To hit: no roll, it hits automatically: ${hit ? (crit ? '**CRITICAL HIT**' : '**HIT**') : '**MISS**'}` : `To hit: d20${raw} +${a.toHit}${eDice.text} = **${total}** vs AC ${ac}${coverAC ? ` (${m.cover} cover +${coverAC})` : ''}${ifx && ifx.ac ? ` (${ifx.acWhy})` : ''}: ${hit ? (crit ? '**CRITICAL HIT**' : '**HIT**') : '**MISS**'}`];
  if (note && (!sure || !hit || crit)) lines.push(`*${note}*`);
  logMsg(lines.join('\n'));
  // Mirror Image: a duplicate may take the hit; Armor of Agathys answers a melee hit (js/spellfx.js)
  if (hit && window.SpellFX) { const mh = SpellFX.onHit(e, !ranged, sure); if (mh && mh.miss) { logMsg(mh.line); hit = false; } }
  if (!hit) { if (window.Monsters && Monsters.onMiss) Monsters.onMiss(e, a); return; }      // "Hit or Miss: ..." (js/monsters.js)
  let dmg = 0; const parts = [], typed = [];
  const add = (d, tag = '') => { const r = foeDice(d.dice, crit); dmg += r.total; parts.push(`${r.text} ${d.type}${tag}`); typed.push({ amount: r.total, type: d.type }); };
  // "2d6 + 2, or 2d8 + 2 if it moved 20+ feet straight toward the target" (a Giant Seahorse's Ram, a Goat's), "or 1d4 if the swarm is
  // Bloodied", "or 4d6 + 4 if the chimera had Advantage": when that holds the other dice are rolled in place of the hit's own (js/monsters.js M.altOf)
  const ra = window.Monsters && Monsters.altOf ? Monsters.altOf(e, a, { adv: adv && !dis }) : null, swap = ra && ra.on ? ra.alt : null;
  if (ra && !swap && ra.base) add(ra.base);
  (a.damage || []).forEach(d => {
    if (d === swap) { add(d, ` (${ra.tag})`); return; }
    if (d.alt || (swap && d === ra.plain)) return;
    if (d.if && !(/advantage/i.test(d.if) && adv && !dis)) return;
    if (window.Monsters && Monsters.skipDamage(e, a, d)) return;      // "an extra 1d6 if it moved 20+ feet straight toward the target" (js/monsters.js)
    add(d);
  });
  if (ra && ra.plus) add(ra.plus);      // "—plus 4 (1d8) Acid damage" a fight saved before the stat block listed it apart
  // a run-up's extra dice that only the hit text has (the 2014 packs): js/monsters.js
  const cx = window.Monsters && Monsters.chargeExtra ? Monsters.chargeExtra(e, a, ranged) : null;
  if (cx) { const r = foeDice(cx.dice, crit); dmg += r.total; parts.push(`${r.text} ${cx.type} (run-up)`); typed.push({ amount: r.total, type: cx.type }); }
  // What the hit does besides damage (Grappled, Prone, a save against poison...): js/monsters.js
  let hurt = null;   // the damage taken, for a drain of the Hit Point maximum (js/monsters.js)
  const rider = () => { if (window.Monsters) Monsters.onHit(e, a, { adv: adv && !dis, crit, hurt }); };
  if (!dmg) { const nd = window.Monsters && Monsters.noDamageWhy ? Monsters.noDamageWhy(e, a) : ''; logMsg(nd ? `*(${nd}.)*` : '*(No damage listed: check its stat block: ⋯ on its card.)*'); rider(); return; }   // nd: a Rug of Smothering grapples in place of its damage
  // Your reactions and resistances (Uncanny Dodge, Deflect Attacks, Rage...)
  const inc = window.FX ? FX.incoming(typed, { attack: true, melee: !ranged, source: e, crit }) : null;
  logMsg(`Damage: ${parts.join(' + ')} = **${dmg}**` + (inc && (inc.total !== dmg || inc.lines.length) ? `${inc.lines.length ? '\n' + inc.lines.join('\n') : ''}${inc.total !== dmg ? `\n*${inc.notes.join('; ') || 'features'}: you take **${inc.total}***` : ''}` : ''));
  if (!inc || inc.total > 0) damagePlayer(inc ? inc.total : dmg, e.name, crit);
  hurt = { total: inc ? inc.total : dmg, parts: (inc && inc.parts) || typed };
  rider();
  if (window.FX) FX.flushAfter();
}

// --- WEAPONS ---
function addQuickWeapon(n = 'Longsword', a = 'str', d = '1d8', t = 'Slashing', p = true, range = 'melee') {
  S.weapons.push({ id: newId(), name: n, ability: a, dmgDice: d, dmgType: t, isProf: p, range });
  renderWeapons(); renderPlay(); saveData();
}
function updateWeapon(id, field, val) { const w = S.weapons.find(x => x.id === id); if (w) { w[field] = val; delete w.placeholder; renderWeapons(); renderPlay(); saveData(); } }
function removeWeapon(id) { S.weapons = S.weapons.filter(x => x.id !== id); renderWeapons(); renderPlay(); saveData(); }
// How many of a weapon are in hand: a row can carry a count (qty, 1 when not set), and each one thrown at a foe
// out of reach (js/range.js) leaves the hand (w.thrown) until the thrown weapons are picked up again.
function weaponsInHand(w) { return Math.max(0, (parseInt(w && w.qty) || 1) - (parseInt(w && w.thrown) || 0)); }
// Thrown weapons lying about, for the whole party: [{ who, name, n }]
function thrownWeapons() {
  const out = [];
  const add = (who, list) => (list || []).forEach(w => { const n = parseInt(w && w.thrown) || 0; if (n > 0) out.push({ who, name: w.name, n }); });
  P.members.forEach(m => add(memberName(m), m.id === P.activeId ? S.weapons : (m.data || {}).weapons));
  return out;
}
const thrownText = list => list.map(x => `${x.who}: ${x.name}${x.n > 1 ? ' ×' + x.n : ''}`).join(', ');
// Pick every thrown weapon up again (the whole party's). After a fight it is free; during one you have to be where it landed.
function pickUpThrown() {
  const list = thrownWeapons(); if (!list.length) return false;
  P.members.forEach(m => (m.id === P.activeId ? S.weapons : (m.data || {}).weapons || []).forEach(w => { if (w && w.thrown) delete w.thrown; }));
  logMsg(`🎯 Picked up the thrown weapons (${thrownText(list)}).`);
  renderWeapons(); renderPlay(); if (window.Battle && Battle.render) Battle.render(); saveData();
  return true;
}
function weaponToHit(w) { return FX.toHit(w); }

// Read mode's one line per weapon: to hit, damage, range (the same numbers as the attack)
function weaponLine(w) {
  let hit;
  try { const p = FX.attackPreview(w, null); hit = `${fmtMod(p.toHit)} to hit · ${p.dmg}`; } catch (e) { hit = `${w.dmgDice} ${w.dmgType}`; }
  return `${hit} · ${w.range === 'ranged' ? 'ranged' : 'melee'}`;
}
// Weapon editor (Character tab)
function renderWeapons() {
  const opts = ['str','dex','int','wis','cha'];
  $('quickWeapons').innerHTML = S.weapons.map(w => `
    <div class="weapon-card">
      <div class="wpn-read read-only"><strong>${esc(w.name)}</strong>${(parseInt(w.qty) || 1) > 1 ? ` <span class="muted">×${weaponsInHand(w)}</span>` : ''}<span class="muted">${weaponLine(w)}</span></div>
      <div class="wf-grid edit-only">
        <label class="add-f wf-name">Name <input type="text" value="${esc(w.name)}" onchange="updateWeapon(${w.id}, 'name', this.value)"></label>
        <label class="add-f">Ability <select onchange="updateWeapon(${w.id}, 'ability', this.value)">${opts.map(o => `<option value="${o}" ${w.ability === o ? 'selected' : ''}>${o.toUpperCase()}</option>`).join('')}</select></label>
        <label class="add-f">Range <select onchange="updateWeapon(${w.id}, 'range', this.value)"><option value="melee" ${w.range !== 'ranged' ? 'selected' : ''}>Melee</option><option value="ranged" ${w.range === 'ranged' ? 'selected' : ''}>Ranged</option></select></label>
        <label class="add-f">Damage <input type="text" value="${esc(w.dmgDice)}" onchange="updateWeapon(${w.id}, 'dmgDice', this.value)"></label>
        <label class="add-f wf-type">Damage type <input type="text" value="${esc(w.dmgType)}" onchange="updateWeapon(${w.id}, 'dmgType', this.value)"></label>
        <label class="add-f" title="How many you carry. One thrown at a foe leaves your hand until you pick the thrown weapons up (Play tab).${w.thrown ? ` ${w.thrown} thrown, ${weaponsInHand(w)} in hand.` : ''}">Quantity <input type="number" min="1" value="${parseInt(w.qty) || 1}" onchange="updateWeapon(${w.id}, 'qty', Math.max(1, parseInt(this.value) || 1))"></label>
      </div>
      <div class="wf-foot edit-only">
        <label><input type="checkbox" ${w.isProf ? 'checked' : ''} onchange="updateWeapon(${w.id}, 'isProf', this.checked)"> Proficient</label>
        <button class="mini-btn ghost" onclick="removeWeapon(${w.id})" aria-label="Remove ${esc(w.name)}">Remove</button>
      </div>
    </div>`).join('');
}

function currentTarget() { return S.enemies.find(e => e.id === S.targetId && e.hp > 0) || null; }

function rollAttack(id) { return FX.rollAttack(id); }   // riders, crit range, masteries, rerolls (js/features-ui.js)

// --- ENEMIES ---
function damageEnemy(e, amount, byType) {      // byType: its type(s) when known, for a Cloaker's split (Monsters.attachShare)
  // Resistance to all damage from an effect on the foe (Potion of Invulnerability from an encounter note): half, rounded down
  const res = amount > 0 ? (e.effects || []).find(x => x && x.mods && [].concat(x.mods.resist || []).includes('all')) : null;
  const full = amount; if (res) amount = Math.floor(amount / 2);
  const took = window.Monsters && Monsters.attachShare ? Monsters.attachShare(e, amount, byType) : amount;      // a Cloaker attached to a hero splits it
  e.hp = Math.max(0, (parseInt(e.hp) || 0) - took);
  const rgn = took > 0 && window.Monsters && Monsters.regenHit ? Monsters.regenHit(e, byType) : '';      // a Troll's Acid or Fire
  let msg = `${res ? `${res.name}: Resistance, ${full} becomes ${amount}. ` : ''}${e.name}: ${e.hp}/${e.maxHp} HP${rgn}`;
  if (e.hp === 0 && window.Monsters && Monsters.regenHold && Monsters.regenHold(e)) {
    msg = `${res ? `${res.name}: Resistance, ${full} becomes ${amount}. ` : ''}${e.name}: **0 HP**, not dead yet: it dies only if it starts its turn at 0 HP and doesn't regenerate.${rgn}`;
    if (S.targetId === e.id) { const next = S.enemies.find(x => x.hp > 0); if (next) S.targetId = next.id; }
  } else if (e.hp === 0) {
    const next = S.enemies.find(x => x.hp > 0);
    if (S.targetId === e.id) S.targetId = next ? next.id : null;
    msg = `${res ? `${res.name}: Resistance, ${full} becomes ${amount}. ` : ''}${e.name}: **defeated!** 💀${next && S.targetId === next.id ? ` Now targeting ${next.name}.` : ''}`;
    if (window.Monsters) { Monsters.sweep(); Monsters.onDeath(e); }   // its grapple ends with it; Death Burst
  }
  renderEnemies(); renderPlay();
  return msg;
}
// Damage of a known type to a foe ('fire', or { fire: 6, slashing: 4 }): first its stat block's Immunities, Resistances and
// Vulnerabilities, and the underwater Fire Resistance (Situations.foeDamage, js/situations.js), then damageEnemy.
// opts: { magical, silvered, adamantine, spell } (a "nonmagical attacks" Resistance). Returns damageEnemy's message.
function damageEnemyTyped(e, amount, byType, opts) {
  const fd = window.Situations && Situations.foeDamage ? Situations.foeDamage(e, amount, byType, opts) : { amount, note: '' };
  return `${fd.note ? `*${fd.note}* ` : ''}${damageEnemy(e, fd.amount, fd.byType || byType)}`;
}
function enemyDamageFromInput(id, sign) {
  const e = S.enemies.find(x => x.id === id); const v = parseInt($(`edmg-${id}`).value) || 0;
  if (!e || !v) return;
  if (sign < 0) logMsg(`🩸 ${damageEnemy(e, v)} (took ${v})`);
  else { e.hp = Math.min(e.maxHp, e.hp + v); logMsg(`💚 ${e.name} heals ${v} (${e.hp}/${e.maxHp}).`); renderEnemies(); renderPlay(); }
  saveData();
}

// Names for count new foes called name that no foe on the list has yet (case ignored): a lone one keeps the plain name if no foe
// has it or a numbered one; otherwise they are numbered, after the plain one (it counts as 1), in the free numbers. Stirge, Stirge 2.
function freeFoeNames(name, count = 1) {
  const taken = new Set(S.enemies.map(e => String(e.name).toLowerCase())), low = name.toLowerCase(), plain = taken.has(low);
  if (count === 1 && !plain && ![...taken].some(t => t.startsWith(low + ' ') && /^\d+$/.test(t.slice(low.length + 1)))) return [name];
  const out = [];
  for (let i = plain ? 2 : 1; out.length < count; i++) if (!taken.has(`${name} ${i}`.toLowerCase())) out.push(`${name} ${i}`);
  return out;
}
function addEnemy() {
  const name = $('newEnemyName').value.trim() || 'Enemy';
  const hp = parseInt($('newEnemyHP').value) || 10;
  const ac = parseInt($('newEnemyAC').value) || 10;
  const initBonus = parseInt($('newEnemyInit').value) || 0;
  const count = Math.max(1, Math.min(12, parseInt($('newEnemyCount').value) || 1));
  const slug = monsterSlugByName(name), names = freeFoeNames(name, count);
  for (let i = 1; i <= count; i++) {
    const base = { id: newId(), name: names[i - 1], hp, maxHp: hp, ac, initBonus, init: '', conditions: {} };
    const e = slug ? { ...SRDEngine.monsterToEnemy(slug, { id: base.id, name: base.name }), hp, maxHp: hp, ac, initBonus, init: '', actions: undefined } : base;
    S.enemies.push(e);
    if (S.combat.active) joinCombat(e);
  }
  if (!currentTarget()) S.targetId = S.enemies.find(e => e.hp > 0)?.id || null;
  ['newEnemyName','newEnemyHP','newEnemyAC','newEnemyInit','newEnemyCount'].forEach(id => { $(id).value = ''; });
  $('monsterInfo').textContent = '';
  renderEnemies(); renderPlay(); saveData();
}
function removeEnemy(id) {
  const cur = S.combat.order[S.combat.turn];
  const itsTurn = S.combat.active && !!cur && cur.id === id;   // removing the creature whose turn it is
  S.enemies = S.enemies.filter(x => x.id !== id);
  S.combat.order = S.combat.order.filter(o => o.id !== id);
  if (S.targetId === id) S.targetId = S.enemies.find(e => e.hp > 0)?.id || null;
  if (itsTurn) {
    // The turn passes to whoever is next in the order (it used to jump back to the top of the order,
    // which gave the first creature an extra turn). nextTurn() also ends the fight if no foe is left.
    S.combat.turn--; renderEnemies(); nextTurn(); saveData(); return;
  }
  if (S.combat.active) S.combat.turn = Math.max(0, S.combat.order.indexOf(cur));
  renderEnemies(); renderPlay(); saveData();
}
function setTarget(id) { S.targetId = id; renderEnemies(); renderPlay(); saveData(); }
function clearDefeated() {
  S.enemies.filter(e => e.hp <= 0).map(e => e.id).forEach(id => removeEnemy(id));
}

function hpBarHTML(cur, max, cls = '') {
  const pct = max ? Math.max(0, Math.min(100, Math.round(100 * cur / max))) : 0;
  const color = pct > 50 ? 'ok' : pct > 25 ? 'warn' : 'bad';
  return `<div class="hpbar ${cls} ${color}"><div style="width:${pct}%"></div><span>${cur}/${max}</span></div>`;
}

function renderEnemies() {
  const el = $('enemyTracker'); if (!el) return;
  const order = S.combat.active ? S.combat.order.map(o => o.id) : [];
  const list = [...S.enemies].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const current = S.combat.active ? S.combat.order[S.combat.turn]?.id : null;
  el.innerHTML = list.map(e => {
    const down = e.hp <= 0, targeted = S.targetId === e.id;
    return `<div class="enemy-card ${targeted ? 'targeted' : ''} ${down ? 'down' : ''} ${current === e.id ? 'current' : ''}">
      <div class="enemy-top">
        <button class="enemy-name" title="Target this enemy" onclick="setTarget(${e.id})">${targeted ? '🎯 ' : ''}${esc(e.name)}</button>
        <span class="muted">AC ${esc(e.ac)}${S.combat.active && e.init !== '' ? ` · Init ${e.init}` : ''}</span>
        <button class="mini-btn ghost" title="Remove" onclick="removeEnemy(${e.id})" aria-label="Remove">✕</button>
      </div>
      ${hpBarHTML(e.hp, e.maxHp, 'small')}
      <div class="enemy-controls">
        <input type="number" class="dmg-in" id="edmg-${e.id}" placeholder="amt" min="0">
        <button class="mini-btn" title="Damage" onclick="enemyDamageFromInput(${e.id}, -1)">🩸</button>
        <button class="mini-btn" title="Heal" onclick="enemyDamageFromInput(${e.id}, 1)">💚</button>
        ${conditionChipsHTML(e.conditions || {}, k => `setEnemyCondition(${e.id}, '${k}', false)`, `addEnemyCondition(${e.id}, this.value)`)}
      </div>
      ${(e.attacks || []).length && !down ? `<div class="enemy-attacks">${e.attacks.map((a, i) => { const why = blockReason(enemyRestrictions(e), ['attack', 'action']) || (window.Monsters && Monsters.attackWhy ? Monsters.attackWhy(e, a) : null); return `<button class="mini-btn ${why ? 'blocked' : ''}" title="${esc(why ? "Can't attack: " + why : e.name + ' attacks')}" onclick="enemyAttack(${e.id}, ${i})">👹 ${esc(a.name)} +${a.toHit}</button>`; }).join('')}${P.members.length > 1 ? `<select id="etgt-${e.id}" class="chip-add" title="Who it attacks" aria-label="Who ${esc(e.name)} attacks">${P.members.map(m => `<option value="${m.id}" ${m.id === P.activeId ? 'selected' : ''}>→ ${esc(memberName(m))}</option>`).join('')}</select>` : ''}</div>` : ''}
    </div>`;
  }).join('') || '<div class="muted">No enemies yet.</div>';
}

// --- TURN ORDER ---
let lastInitDice = [];   // the dice of the last rollEnemyInit (both of them when it rolled with Disadvantage)
function rollEnemyInit(e, dis = false) { const a = die(20), b = dis ? die(20) : null, r = dis ? Math.min(a, b) : a; lastInitDice = dis ? [a, b] : [a]; e.init = r + (parseInt(e.initBonus) || 0); return r; }
function sortOrder() { S.combat.order.sort((a, b) => b.init - a.init || (isMemberId(a.id) ? -1 : isMemberId(b.id) ? 1 : 0)); }

// surprise: 'foes' (the enemies are surprised) or 'party' (you are). 2024 rules: the surprised roll Initiative with Disadvantage.
function startCombat(opts = {}) {
  if (!S.enemies.some(e => e.hp > 0)) { logMsg(S.enemies.length ? '⚠️ Every foe in the tracker is at 0 HP: add a new one (or give one HP back) before starting combat.' : '⚠️ Add at least one enemy before starting combat.'); return; }
  const surprise = opts && typeof opts === 'object' ? opts.surprise || null : null;
  S.combat = { active: true, round: 1, turn: 0, order: [], surprise };
  // "Once a turn" marks are keyed round:turn, which every fight repeats: a foe or hero kept from the last fight must not find its old ones
  S.enemies.forEach(e => { ['_atk', '_ab', '_mv', '_once', '_again', '_disengaged'].forEach(k => delete e[k]); (e.spellHolds || []).forEach(h => delete h.hitKey); if (e.conc && e.conc.zone) delete e.conc.zone.once; });   // and Conjure Animals' once-a-turn save (js/spellrules.js), a kept foe Spirit Guardians' once-a-turn saves (js/monsters.js)
  [S, ...P.members.filter(m => m.id !== P.activeId).map(m => m.data || {})].forEach(d => { if (d.deathSaves) delete d.deathSaves.rolledAt; (d.effects || []).forEach(x => { if (x.resistType) delete x.used; }); if (d.concentration) delete d.concentration.sgTurn; });   // and the Resistance cantrip's once-a-turn 1d4, Spirit Guardians' once-a-turn save (js/spellrules.js)
  if (window.Battle) Battle.foeActed = Battle.aiBusy = Battle.partialOffer = null;
  const lines = [`⚔️ **Combat starts!**${surprise === 'foes' ? ' The enemies are **surprised** (Disadvantage on Initiative).' : surprise === 'party' ? ' The party is **surprised** (Disadvantage on Initiative).' : ''} Initiative:`];
  const pDis = surprise === 'party' ? 'surprised' : false;
  P.members.forEach(m => {
    if (memberDead(m)) return;
    let total, text;
    if (m.id === P.activeId) {
      const p = rollPlayerInitiative(true, pDis); total = p.total;
      text = `d20${p.r.raw} ${fmtMod(p.bonus)} = **${total}**${p.r.notes.length ? ` *(${p.r.notes.join('; ')})*` : ''}`;
    } else {
      const a = die(20), b = die(20), adv = memberHasInitAdv(m) && !pDis, dis = pDis && !memberHasInitAdv(m), r = adv ? Math.max(a, b) : dis ? Math.min(a, b) : a, bonus = memberInitBonus(m);
      total = r + bonus; text = `d20${adv ? `[${a},${b}] adv` : dis ? `[${a},${b}] dis` : `(${a})`} ${fmtMod(bonus)} = **${total}**`;
    }
    S.combat.order.push({ id: m.id, init: total });
    lines.push(`• ${memberName(m)}${m.control === 'auto' ? ' 🤖' : ''}: ${text}`);
  });
  S.enemies.filter(e => e.hp > 0).forEach(e => {
    const r = rollEnemyInit(e, surprise === 'foes');
    S.combat.order.push({ id: e.id, init: e.init });
    lines.push(`• ${e.name}: d20${lastInitDice.length > 1 ? `[${lastInitDice.join(',')}] dis` : `(${r})`} ${fmtMod(parseInt(e.initBonus) || 0)} = **${e.init}**`);
  });
  sortOrder();
  if (!currentTarget()) S.targetId = S.enemies.find(e => e.hp > 0)?.id || null;
  logMsg(lines.join('\n'));
  announceTurn();
}

function joinCombat(e) {
  const r = rollEnemyInit(e);
  const cur = S.combat.order[S.combat.turn];
  S.combat.order.push({ id: e.id, init: e.init });
  sortOrder();
  S.combat.turn = S.combat.order.indexOf(cur);
  logMsg(`➕ ${e.name} joins combat (initiative d20(${r}) = ${e.init}).`);
}

function combatantName(o) {
  if (isMemberId(o.id)) { const m = memberById(o.id); return m ? memberName(m) : '?'; }
  return S.enemies.find(e => e.id === o.id)?.name || '?';
}
// True when it's a party member's turn (the one on screen).
function isPlayerTurn() { const o = S.combat.order[S.combat.turn]; return S.combat.active && o && isMemberId(o.id); }

function announceTurn() {
  const o = S.combat.order[S.combat.turn]; if (!o) return;
  if (window.FX) FX.tick(o.id, 'start');   // conditions and effects from features that last until this creature's turn
  if (window.Monsters) Monsters.tick(o.id, 'start');   // Recharge rolls, and what a monster's ability left on the heroes (js/monsters.js)
  { const f = S.enemies.find(x => x.id === o.id); if (f) foeDodgeEnd(f); }   // a foe's Dodge lasts until its next turn starts
  if (isMemberId(o.id)) {
    const m = memberById(o.id);
    if (o.id !== P.activeId) switchMember(o.id, true);
    startOfPlayerTurn();
    const atZero = (parseInt($('charHP').value) || 0) <= 0;
    const auto = m?.control === 'auto';
    const stable = atZero && (S.deathSaves.successes || 0) >= 3 && (S.deathSaves.failures || 0) < 3;
    const lost = !atZero && !auto && typeof pcRestrictions === 'function' ? (r => r.blocked.action && r.blocked.bonus ? r.blocked.action : '')(pcRestrictions()) : '';   // the Auto player says it itself (autoPCTurn)
    logMsg(`▶️ **Round ${S.combat.round}: ${memberName(m)}'s turn**${auto ? ' 🤖' : ''}.${stable ? ' Stable at 0 HP: no death save.' : atZero ? ' At 0 HP: roll a death save.' : ''}${lost ? ` ${cap(lost)}: the turn is lost.` : ''}`);
    renderEnemies(); renderPlay(); saveData();
    if (auto) { clearTimeout(autoTimer); autoTimer = setTimeout(autoPCTurn, 800); }
  } else {
    const fo = S.enemies.find(e => e.id === o.id), flost = fo && fo.hp > 0 && typeof enemyRestrictions === 'function' ? (r => r.blocked.action && r.blocked.bonus ? r.blocked.action : '')(enemyRestrictions(fo)) : '';
    logMsg(`▶️ Round ${S.combat.round}: **${combatantName(o)}**'s turn.${flost ? ` ${cap(flost)}: the turn is lost.` : ''}`);
    renderEnemies(); renderPlay(); saveData();
    { const f = S.enemies.find(e => e.id === o.id); if (f && f.hp <= 0) { endTurnSoon(300); return; } }    // it died at the start of its turn (a Troll that didn't regenerate)
    if (P.autoMonsters) { clearTimeout(autoTimer); autoTimer = setTimeout(() => { if (P.autoMonsters) autoMonsterTurn(S.enemies.find(e => e.id === o.id)); }, 800); }   // switched off in the meantime: you play it
  }
}

function nextTurn() {
  if (!S.combat.active) return;
  clearTimeout(autoTimer);
  if (window.FX) FX.turnEnds();
  { const cur = S.combat.order[S.combat.turn]; if (window.Monsters && cur) Monsters.tick(cur.id, 'end'); }   // repeated saves, "until the end of its next turn"
  const hold = e => !!(window.Monsters && Monsters.regenHold && Monsters.regenHold(e));      // a Troll at 0 HP still gets its turn to regenerate
  if (!S.enemies.some(e => (e.hp > 0 || hold(e)) && !(window.KnockOut && KnockOut.is(e)))) { endCombat(); return; }     // a knocked-out foe does not keep the fight going
  if (!P.members.some(m => memberUp(m))) {
    logMsg('☠️ **The whole party is down.** Combat ends.'); endCombat(); return;
  }
  const n = S.combat.order.length;
  for (let step = 0; step < n; step++) {
    S.combat.turn++;
    if (S.combat.turn >= n) { S.combat.turn = 0; S.combat.round++; }
    const o = S.combat.order[S.combat.turn];
    if (isMemberId(o.id)) { const m = memberById(o.id); if (m && !memberDead(m)) break; continue; }
    const e = S.enemies.find(x => x.id === o.id);
    if (e && (e.hp > 0 || hold(e))) break;                 // skip defeated enemies
  }
  announceTurn();
}

// Effects that end or tick down at the start of your turn.
function startOfPlayerTurn() {
  const ended = [];
  S.trackers.forEach(t => { if (t.isToggledOn && t.endsOn === 'nextTurn') { t.isToggledOn = false; ended.push(t.name); } });
  Object.keys(S.conditions).forEach(k => {
    const c = S.conditions[k];
    if (c && typeof c === 'object' && c.rounds) { c.rounds--; if (c.rounds <= 0) { delete S.conditions[k]; ended.push(cap(k)); } }
  });
  if (ended.length) logMsg(`⌛ Ended: ${ended.join(', ')}.`);
  if (window.FX) FX.turnStart();             // Heroic Warrior, Survivor, initiative features on the first turn
  renderConditions(); renderTrackers();
}

function endCombat() {
  clearTimeout(autoTimer);
  const ended = [];
  const stop = t => { if (t.isToggledOn && (t.endsOn === 'combat' || t.endsOn === 'nextTurn')) { t.isToggledOn = false; ended.push(t.name); } };
  S.trackers.forEach(stop);
  P.members.forEach(m => { if (m.id !== P.activeId) (m.data.trackers || []).forEach(stop); });
  if (window.FX) FX.endCombat();
  if (window.Monsters) Monsters.endCombat();
  S.enemies.forEach(foeDodgeEnd);
  const defeated = S.enemies.filter(e => e.hp <= 0).length;
  S.combat = { active: false, round: 0, turn: 0, order: [] };
  logMsg(`🏁 **Combat over.** ${defeated} enem${defeated === 1 ? 'y' : 'ies'} defeated.${ended.length ? ` Ended: ${ended.join(', ')}.` : ''}`);
  { const th = thrownWeapons(); if (th.length) logMsg(`🎯 Thrown weapons are still lying where they landed (${thrownText(th)}). Press **Pick up thrown** on the Play tab to take them back.`); }
  refreshSheet(); renderEnemies(); renderPlay();
}

// --- DEATH SAVES ---
function toggleDeathSave(type, idx) {
  S.deathSaves[type] = S.deathSaves[type] === idx + 1 ? idx : idx + 1;
  renderDeathSaves(); saveData();
}
function renderDeathSaves() {
  const box = $('deathSaveBox'); if (!box) return;
  const atZero = (parseInt($('charHP').value) || 0) <= 0 && (parseInt($('charMaxHP').value) || 0) > 0;
  box.style.display = atZero ? 'block' : 'none';
  for (let i = 0; i < 3; i++) {
    $(`ds-s-${i}`).classList.toggle('used', i < S.deathSaves.successes); $(`ds-s-${i}`).setAttribute('aria-pressed', i < S.deathSaves.successes);
    $(`ds-f-${i}`).classList.toggle('used', i < S.deathSaves.failures); $(`ds-f-${i}`).setAttribute('aria-pressed', i < S.deathSaves.failures);
  }
}
function rollDeathSave() {
  // Dead, or Stable after three successes: there is nothing left to roll (damage at 0 HP ends Stable, see damagePlayer).
  if ((S.deathSaves.failures || 0) >= 3) { logMsg(`☠️ ${$('charName').value || 'This character'} is dead: no death save to roll.`); return; }
  if ((S.deathSaves.successes || 0) >= 3) { logMsg(`🛌 ${$('charName').value || 'This character'} is **Stable** at 0 HP: no death save to roll. Healing wakes them; damage makes them start dying again.`); return; }
  // One death save a turn, at the start of your own turn (clicking 🎲 Roll again does nothing until the next one)
  const turnKey = S.combat.active ? `${S.combat.round}.${S.combat.turn}` : null;
  if (turnKey && S.deathSaves.rolledAt === turnKey) { logMsg(`💀 ${$('charName').value || 'This character'} already rolled a death save this turn. The next one is on their next turn.`); return; }
  if (turnKey) S.deathSaves.rolledAt = turnKey;
  const bh = (S.effects || []).find(x => x.mods && x.mods.advDeath), r0 = die(20), r1 = bh ? die(20) : 0;      // Beacon of Hope: Advantage
  // A death save is a saving throw (SRD 5.2.1 "unlike other saving throws..."), so a d20 Test: Bless, Bardic Inspiration and Exhaustion count.
  // The natural die decides 1 and 20; the total decides success (10 or higher).
  let nat = Math.max(r0, r1);
  const bless = effectDice('death', S.effects), exh = 2 * (parseInt(S.exhaustion) || 0);
  let total = nat + (bless.total || 0) - exh;
  let msg = `💀 **Death Save**: d20${bh ? `[${r0},${r1}]` : `(${nat})`}${bless.total ? bless.text : ''}${exh ? ` -${exh} (Exhaustion)` : ''}${bless.total || exh ? ` = ${total}` : ''}${bh ? ` *(Advantage: ${bh.name})*` : ''}: `;
  const fx = window.FX ? FX.adjustD20('death', { roll: nat }, total, { dc: 10 }) : null;   // Survivor, Halfling Luck, Bardic Inspiration
  if (fx && (fx.roll !== nat || fx.total !== total)) { nat = fx.roll; total = fx.total; msg += `*${fx.note}* → ${total}: `; }
  if (nat === 20) { $('charHP').value = 1; S.deathSaves = { successes: 0, failures: 0 }; msg += '**natural 20! You regain 1 HP.**'; }
  else if (nat === 1) { S.deathSaves.failures = Math.min(3, S.deathSaves.failures + 2); msg += '**natural 1: two failures.**'; }
  else if (total >= 10) { S.deathSaves.successes = Math.min(3, S.deathSaves.successes + 1); msg += '**success**'; }
  else { S.deathSaves.failures = Math.min(3, S.deathSaves.failures + 1); msg += '**failure**'; }
  if (S.deathSaves.successes >= 3) { S.deathSaves.failures = 0; msg += '\nThree successes: you are **Stable** at 0 HP.'; }
  if (S.deathSaves.failures >= 3) msg += '\nThree failures: **you die.** ☠️';
  logMsg(msg);
  hpChanged(true);
}
