// =====================================================================
// UTILITIES: DOM helpers, dice, math, and the adventure log.
// All files are plain scripts (no modules) so the app runs by
// double-clicking index.html. They share globals; load order matters
// (see the bottom of index.html).
// =====================================================================

const $ = id => document.getElementById(id);
const ABILS = ['str','dex','con','int','wis','cha'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const fmtMod = n => (n >= 0 ? `+${n}` : `${n}`);
// Unique ids: a counter that starts above every id older versions made (time + up to 1,000).
let lastId = Date.now() * 1000;
const newId = () => ++lastId;

// Escape text before putting it into HTML, so names with quotes or < > can't break the page.
const ESC_CHARS = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ESC_CHARS[c]);
}
// Feature files add to a sheet action without editing it: wrap('endCombat', (orig, args) => { ...; return orig(...args); }).
// A name that is not a function yet is left alone.
function wrap(name, fn) { const o = window[name]; if (typeof o !== 'function') return; window[name] = function (...a) { return fn.call(this, o, a); }; }
// Up to two initials for a portrait ("Aldric Vane" -> "AV").
const initialsOf = name => String(name || '').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

// A sheet with no name is "You" in the log, and takes the verb's plain form: `${who()} ${verbFor(who(), 'takes')} 5 damage` reads
// "Bob takes" or "You take". Only the first word changes ('tries to grapple'). An empty name counts as "You".
const PLAIN_VERB = { is: 'are', was: 'were', has: 'have' };
function verbFor(who, verb) {
  if (who && who !== 'You') return verb;
  return String(verb).replace(/^([a-z]+?)(n't)?(?![a-z'])/i, (m, v, not = '') => (PLAIN_VERB[v]
    || (/^.ies$/i.test(v) ? v.slice(0, -1) : /ies$/i.test(v) ? v.slice(0, -3) + 'y' : /(ss|sh|ch|x|zz|o)es$/i.test(v) ? v.slice(0, -2) : v.replace(/([^s])s$/i, '$1'))) + not);
}
// "Bob's" or "your"; at the start of a sentence: whose(who(), 'Your').
const whose = (who, your = 'your') => (who && who !== 'You' ? `${who}'s` : your);
// The pronoun that goes with who: pron(who, 'you', 'them') is "you" for a sheet with no name, "them" for Bob.
const pron = (who, you, they) => (who && who !== 'You' ? they : you);

// Fills an element with HTML, but only when the HTML differs from what the last call put there.
// Redraws run after every click, and most of the screen is the same as before: leaving those parts
// alone saves the browser from rebuilding and laying them out again (and keeps focus and scroll).
// If the user types in or changes a control inside the element, the next call always redraws it,
// so a redraw still resets a box whose value was not accepted. Returns true when it redrew.
const lastHTML = new WeakMap();
function setHTML(el, html) {
  if (!el || lastHTML.get(el) === html) return false;
  settleFocus(el);
  el.innerHTML = html; lastHTML.set(el, html);
  return true;
}
// Call before replacing an element's contents. A box with a typed value that was not confirmed yet
// fires its change handler at the moment it is taken off the page; when that handler redraws the same
// part of the screen, the browser stops with "The node to be removed is no longer a child of this node".
// Giving up focus first runs that handler before the redraw instead of in the middle of it.
function settleFocus(el) {
  const a = document.activeElement;
  if (el && a && a !== el && a !== document.body && typeof a.blur === 'function' && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && el.contains(a)) a.blur();
}
['input', 'change'].forEach(type => document.addEventListener(type, e => {
  for (let n = e.target; n && n !== document; n = n.parentNode) lastHTML.delete(n);
}, true));

// Saves text as a file through the browser's download.
function downloadFile(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// --- CHARACTER MATH ---
const die = sides => Math.floor(Math.random() * sides) + 1;
const scoreMod = score => Math.floor((score - 10) / 2);
const clampLevel = l => Math.max(1, Math.min(20, parseInt(l) || 1));
const pbFor = level => 2 + Math.floor((clampLevel(level) - 1) / 4);
const charLevel = () => clampLevel($('charLevelNum').value);
const profBonus = () => pbFor(charLevel());
const abilScore = k => parseInt($(`stat${cap(k)}`).value) || 10;
// In a Beast form (Wild Shape, js/wildshape.js) Strength, Dexterity and Constitution are the Beast's.
const abilMod = k => scoreMod(window.WildShape ? WildShape.score(k, abilScore(k)) : abilScore(k));

// Reads a number "spec" from data.js: a number, a {level: value} table, a keyword, or an old-style formula string.
function scaleValue(spec, level = charLevel()) {
  if (spec === null || spec === undefined || spec === '') return 0;
  if (typeof spec === 'number') return spec;
  if (typeof spec === 'object') {
    let v = 0;
    Object.keys(spec).map(Number).sort((a, b) => a - b).forEach(k => { if (level >= k) v = spec[k]; });
    return v;
  }
  const s = String(spec).trim();
  if (/^-?\d+$/.test(s)) return parseInt(s);
  const kw = { level, pb: pbFor(level), halfUp: Math.ceil(level / 2) };
  ABILS.forEach(a => { kw[a + 'Mod'] = Math.max(1, abilMod(a)); });
  if (s in kw) return kw[s];
  const mult = s.match(/^(\d+)\s*\*\s*level$/);
  if (mult) return parseInt(mult[1]) * level;
  return legacyFormula(s, level);
}

// Old saves stored formulas like "level < 3 ? 2 : level < 6 ? 3 : 4". Parse that shape without eval().
function legacyFormula(s, level) {
  const m = s.match(/^level\s*<\s*(\d+)\s*\?\s*(\d+)\s*:\s*(.+)$/);
  if (m) return level < parseInt(m[1]) ? parseInt(m[2]) : legacyFormula(m[3].trim(), level);
  return /^\d+$/.test(s) ? parseInt(s) : 0;
}

// Turns a roll template ("1d10+LEVEL", "HALFUPd6", or a {level: '1d8'} table) into a dice expression.
function expandRoll(t) {
  if (!t) return '';
  if (typeof t === 'object') t = scaleValue(t);
  const L = charLevel();
  return String(t).replace(/HALFUP/g, Math.ceil(L / 2)).replace(/LEVEL/g, L).replace(/PB/g, pbFor(L));
}

// --- DICE ---
function rollDice(expr, doubleDice = false) {
  expr = (expr || '0').toString().replace(/\s+/g, '').toLowerCase();
  let total = 0; const details = [];
  expr.split(/(?=[+-])/).forEach(part => {
    if (!part) return;
    let sign = 1;
    if (part.startsWith('+')) part = part.substring(1);
    else if (part.startsWith('-')) { sign = -1; part = part.substring(1); }
    if (!part) return;
    if (part.includes('d')) {
      let [count, sides] = part.split('d');
      count = parseInt(count) || 1; sides = parseInt(sides) || 6;
      const n = doubleDice ? count * 2 : count; const rolls = []; let sub = 0;
      for (let i = 0; i < n; i++) { const r = die(sides); rolls.push(r); sub += r; }
      total += sign * sub;
      details.push(`${sign === -1 ? '-' : ''}${n}d${sides}[${rolls.join(',')}]`);
    } else {
      const val = parseInt(part) || 0; total += sign * val;
      if (val !== 0) details.push(`${sign === -1 ? '-' : '+'}${val}`);
    }
  });
  return { total, text: details.join(' ') };
}

// Enemy damage dice (combat.js enemyAttack, monsters.js save abilities and auras): rolled, or the stat block's
// average when the party has "Average enemy damage" on (P.avgDamage, the switch on the combat bar). A Critical Hit
// doubles the dice either way; the average is rounded down once, as stat blocks do (2d8+4 → 13, crit 4d8+4 → 22).
function foeDice(expr, crit = false) {
  if (!(typeof P !== 'undefined' && P.avgDamage)) return rollDice(expr, crit);
  let avg = 0; const terms = [];
  (expr || '0').toString().replace(/\s+/g, '').toLowerCase().split(/(?=[+-])/).forEach(part => {
    const sign = part[0] === '-' ? -1 : 1; part = part.replace(/^[+-]/, ''); if (!part) return;
    if (part.includes('d')) { let [c, n] = part.split('d'); c = (parseInt(c) || 1) * (crit ? 2 : 1); n = parseInt(n) || 6; avg += sign * c * (n + 1) / 2; terms.push(`${sign < 0 ? '-' : ''}${c}d${n}`); }
    else { const v = parseInt(part) || 0; avg += sign * v; if (v) terms.push(`${sign < 0 ? '-' : '+'}${v}`); }
  });
  return { total: Math.floor(avg), text: `${terms.join(' ')} (avg)` };
}

// --- ROLL OVERRIDE ---
// Advantage/disadvantage is worked out automatically. This override forces it for the NEXT d20 roll only.
let rollMode = 'normal';
function setMode(mode) {
  rollMode = mode || 'normal';
  const sel = $('rollOverride'); if (sel) sel.value = rollMode;
}

const isOn = v => !!v;                       // conditions may be stored as true or as {source, rounds}
// The conditions that include Incapacitated (SRD; engine/rules.js IMPLIES): one list for every js/ file.
const INCAP_CONDITIONS = ['incapacitated', 'unconscious', 'paralyzed', 'stunned', 'petrified'];
const activeConds = obj => Object.keys(obj || {}).filter(k => isOn(obj[k]));

// Conditions in the shape the shared SRD rules (engine/rules.js) read. A grapple added by hand
// has no known grappler, so its source is dropped (no "attacking someone else" penalty).
function rulesConds(conds) {
  const c = {};
  activeConds(conds).forEach(k => { c[k] = conds[k]; });
  if (c.grappled) {
    const src = typeof c.grappled === 'object' ? c.grappled.source : null;
    const known = S.enemies.some(e => e.id === src) || (typeof isMemberId === 'function' && isMemberId(src));
    c.grappled = { ...(typeof c.grappled === 'object' ? c.grappled : {}), source: known ? src : null };
  }
  return c;
}

// Rolls a d20 Test for the character on screen. Advantage and Disadvantage come from the shared
// SRD rules (SRDEngine.rules.d20Modifiers), the same code the Encounter Table uses: your conditions,
// the target's conditions, active features (passed in as reasons), exhaustion, and the one-roll override.
// kind: 'attack' | 'check' | 'save' | 'initiative'
// Effects in the shape engine/rules.js reads ([{name, mods}]).
function effectsForRules(list) { return (list || []).map(e => ({ name: e.name, mods: { name: e.name, ...(e.mods || {}) } })); }
// Rolls the effect dice for a d20 Test: Bless/Bane on attacks and saves, Guidance on checks.
// Returns { total, text, names }; text reads like " + 1d4[3] (Bless)".
function effectDice(kind, list) {
  const key = kind === 'attack' ? 'attackBonusDice' : kind === 'save' || kind === 'death' ? 'saveBonusDice' : kind === 'check' ? 'checkBonusDice' : null;
  const out = { total: 0, text: '', names: [] };
  if (!key) return out;
  (list || []).forEach(e => {
    const d = e.mods && e.mods[key]; if (!d) return;
    const neg = String(d).startsWith('-'); const r = rollDice(String(d).replace(/^-/, ''));
    out.total += neg ? -r.total : r.total; out.text += ` ${neg ? '−' : '+'} ${String(r.text).replace(/^\+\s*/, '')} (${e.name})`; out.names.push(e.name);
  });
  return out;
}
// The Advantage/Disadvantage a d20 Test would get, without rolling or using up the one-roll override (Brutal Strike asks first).
function d20Mods(kind, ability, { adv = false, dis = false, reasons = [], target = null, ranged = false } = {}) {
  const advIn = [...reasons];
  if (adv && !advIn.length) advIn.push('feature');
  // Armor without training (engine/features.js armorUntrained): Disadvantage on every Strength and Dexterity d20 Test
  const untrained = (ability === 'str' || ability === 'dex') && kind !== 'death' && window.FX && FX.profile ? (() => { try { return FX.profile().armorUntrained; } catch (e) { return null; } })() : null;
  if (untrained) dis = [dis && (typeof dis === 'string' ? dis : 'feature'), `${untrained} armor without training`].filter(Boolean).join(', ');
  if (rollMode === 'adv') advIn.push('manual override');
  const disWhy = [dis && (typeof dis === 'string' ? dis : 'feature'), rollMode === 'dis' && 'manual override'].filter(Boolean).join(', ');

  const actor = { id: typeof P !== 'undefined' ? P.activeId : 'pc-1', conditions: rulesConds(S.conditions), exhaustion: parseInt(S.exhaustion) || 0, effects: effectsForRules(S.effects), ...(window.Light && typeof P !== 'undefined' ? Light.of(P.activeId) : {}) };
  // light and senses (js/light.js): unseen attacker / target, dim light on Perception
  // an effect only for others' attacks (the Help action's distraction: notBy is the helper) is not this actor's
  const mine = x => !(x && x.notBy != null && String(x.notBy) === String(actor.id));
  // speed: a foe's Dodge gives nothing at Speed 0 (js/combat.js foeRulesSpeed)
  const tgt = target ? { id: target.id, conditions: rulesConds(target.conditions), effects: effectsForRules((target.effects || []).filter(mine)), ...(typeof foeRulesSpeed === 'function' ? { speed: foeRulesSpeed(target) } : {}), ...(window.Light ? Light.of(target) : {}) } : null;
  // Range and reach (js/range.js): within 5 ft, an enemy next to a ranged attacker, long range, thrown weapons.
  const rc = kind === 'attack' && target && window.Range ? Range.pcCtx(target, ranged) : null;
  return SRDEngine.rules.d20Modifiers(kind, actor, { ability, target: tgt, ranged, within5: !ranged, ...(rc || {}), reasons: advIn, dis: disWhy || false });
}
function d20Test(kind, ability, opts = {}) {
  const m = d20Mods(kind, ability, opts);
  setMode('normal');                         // override is used up
  const { target = null } = opts, mine = x => !(x && x.notBy != null && String(x.notBy) === String(typeof P !== 'undefined' ? P.activeId : 'pc-1'));
  const notes = [];
  if (m.autoFail) notes.push(`**automatic failure** (${m.autoFail})`);

  const a = die(20), b = die(20);
  let roll = a, raw = `(${a})`;
  if (m.mode === 'adv') { roll = Math.max(a, b); raw = `[${a},${b}]`; notes.unshift(`Advantage: ${m.adv.join(', ')}`); }
  else if (m.mode === 'dis') { roll = Math.min(a, b); raw = `[${a},${b}]`; notes.unshift(`Disadvantage: ${m.dis.join(', ')}`); }
  else if (m.adv.length && m.dis.length) { notes.unshift(`Advantage (${m.adv.join(', ')}) and disadvantage (${m.dis.join(', ')}) cancel out`); }

  const penalty = m.penalty;                 // Exhaustion, plus the target's cover (the same as raising its AC)
  if (m.coverAC) notes.push(`${m.cover} cover -${m.coverAC}`);
  if (penalty - (m.coverAC || 0)) notes.push(`exhaustion -${penalty - (m.coverAC || 0)}`);
  // Effect dice such as Bless (+1d4) or Bane (-1d4). roll stays the raw d20; callers add extra.total.
  const extra = effectDice(kind, S.effects);
  // A one-shot mark on the target (Guiding Bolt) is used up by this attack.
  if (kind === 'attack' && target && target.effects) target.effects = target.effects.filter(x => !(x.oneShot && x.mods && x.mods.attackersAdv && mine(x)));
  return { roll, raw, penalty, notes, autoFail: !!m.autoFail, autoCrit: m.autoCrit, nat20: roll === 20, nat1: roll === 1, extra };
}

// A saving throw of the character on screen, the one copy every feature file rolls through: Advantage from features, the
// species trait and opts.reasons, a named Disadvantage (opts.dis), Bless and Bane dice, Exhaustion, cover (opts.cover) and
// FX.adjustD20 (Indomitable, Luck...). opts.spell adds the Advantage sources against spells, opts.against those against the
// conditions the save avoids or ends (['charmed', 'prone']: Fey Ancestry, Brave...). The caller writes the log line:
// math reads "d20(12) +3 = **15** vs DC 13", notes are the lines for under it.
function pcSaveRoll(abil, dc, { reasons: more = [], spell = false, dis = false, cover = 0, against = [] } = {}) {
  const reasons = advSources(`save_${abil}`).concat(more);
  (spell ? ['spell'] : []).concat(against).forEach(k => advSources(`save_vs_${k}`).forEach(x => { if (!reasons.includes(x)) reasons.push(x); }));
  const spName = $('charRace').value, sp = typeof SPECIES !== 'undefined' ? SPECIES[spName] : null;
  if (sp && sp.saveAdv && sp.saveAdv.includes(abil)) reasons.push(`${spName} trait`);
  const r = d20Test('save', abil, { adv: reasons.length > 0, reasons, dis: dis || false });
  const ex = r.extra && r.extra.total ? r.extra : null, bonus = saveBonus(abil), box = $(`save${abil.toUpperCase()}`);
  const by = (S.effects || []).filter(x => x.mods && x.mods.saveBonusBy && x.mods.saveBonusBy[abil]), byN = by.reduce((t, x) => t + x.mods.saveBonusBy[abil], 0);     // Slow: −2 to DEX saves
  let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0) + cover + byN;
  const fx = window.FX && !r.autoFail ? FX.adjustD20('save', r, total, { ability: abil, proficient: box ? box.checked : false, dc }) : null;
  if (fx) { total = fx.total; r.notes.push(fx.note); }
  return { ok: !r.autoFail && total >= dc, total, autoFail: !!r.autoFail, notes: r.notes,
    math: `d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${by.map(x => ` ${x.mods.saveBonusBy[abil] < 0 ? '−' : '+'} ${Math.abs(x.mods.saveBonusBy[abil])} (${x.name})`).join('')}${cover ? ` +${cover} cover` : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}** vs DC ${dc}` };
}
// ... and with the usual log line. Returns what pcSaveRoll does.
function pcSaveLog(abil, dc, label, opts) {
  const v = pcSaveRoll(abil, dc, opts);
  logMsg(`🎲 **${$('charName').value || 'You'}: ${ABILITY_NAMES[abil]} Save** (${label}): ${v.autoFail ? '**automatic FAIL**' : `${v.math}: ${v.ok ? '**success**' : '**FAIL**'}`}` + (v.notes.length ? `\n*${v.notes.join('; ')}*` : ''));
  return v;
}

// --- ADVENTURE LOG ---
// **bold** and *italic* in log messages become real formatting.
function mdToHtml(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
}
// One click often logs several lines. The log scrolls to the bottom once, after the click has
// finished, instead of once per line (each scroll makes the browser lay the whole log out again).
let logScrollQueued = false;
function logMsg(msg) {
  const el = $('log');
  const div = document.createElement('div');
  div.className = 'log-entry';
  div.innerHTML = mdToHtml(msg);
  if (window.Journal) Journal.tag(div, 'mech');   // its in-game day (js/journal.js)
  // UI-04: a roll's total sits in the margin as a die (drawn by CSS from data-die, hidden from screen readers: the line has the number).
  // Set after day and kind: the saved log is read back in that attribute order (js/state.js sanitizeLogHtml), so a reload changes nothing.
  const tot = /d20[([][^\n]*?= <strong>(-?\d+)<\/strong>/.exec(div.innerHTML); if (tot) div.dataset.die = tot[1];
  el.appendChild(div);
  announce(div.textContent);
  if (logAfterRoll.length && /d20[([]/.test(msg)) flushAfterRoll();    // the roll's own line is in: its reminders follow it
  if (!logScrollQueued) {
    logScrollQueued = true;
    queueMicrotask(() => { logScrollQueued = false; const l = $('log'); if (l) l.scrollTop = l.scrollHeight; });
  }
  saveData();
}
// A11Y-01: what the app writes to the log is read out by screen readers through #srAnnounce (role="status"), not by making
// the editable log live (that would read the player's own typing back). The lines of one click are read together; past 400 characters the newest are kept (a fight's start ends on whose turn it is).
let srQueue = [];
function announce(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t) return;
  if (!srQueue.length) requestAnimationFrame(() => { const a = $('srAnnounce'); const j = srQueue.join(' '), all = j.length > 400 ? '…' + j.slice(-400).replace(/^\S*\s/, '') : j; srQueue = []; if (a) { a.textContent = ''; requestAnimationFrame(() => { a.textContent = all; }); } });
  srQueue.push(t.slice(0, 250));
}
// Tabs (WAI-ARIA tabs pattern, UI overhaul section 6): Left/Right (and Up/Down), Home and End move between the tabs of a
// tablist and pick the one they land on. pick(tab) shows its panel. Used by the Play composer (js/soloflow.js).
function ariaTabsKeys(ev, pick) {
  const list = ev.currentTarget, tabs = [...list.querySelectorAll('[role="tab"]')], i = tabs.indexOf(document.activeElement); if (i < 0) return;
  const k = ev.key, n = tabs.length;
  const j = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
  if (j < 0) return; ev.preventDefault(); ev.stopPropagation(); pick(tabs[j]); tabs[j].focus();
}

// Single-key shortcuts (fight keys 1 … =, Space, B, [ ], ?, F1–F4, and D for DM tools) can be turned off in Solo settings
// (WCAG 2.1.4, A11Y-08). On unless the player turned them off.
let shortcutsPref = null;   // read once (every hotbar button asks on every redraw); another tab's change is picked up below
function shortcutsOn() { if (shortcutsPref === null) { try { shortcutsPref = localStorage.getItem('soloDndShortcuts') !== 'off'; } catch (e) { shortcutsPref = true; } } return shortcutsPref; }
function setShortcuts(on) { shortcutsPref = !!on; try { localStorage.setItem('soloDndShortcuts', on ? 'on' : 'off'); } catch (e) {} if (window.Battle && Battle.render) Battle.render(); }
addEventListener('storage', e => { if (e.key === 'soloDndShortcuts' || e.key === null) shortcutsPref = null; });

// What a roll still being worked out has to say (a kept Heroic Inspiration's reminder): logged right after that roll's
// own line (the next entry with a d20 roll in it), or at the end of the click if no such line comes.
let logAfterRoll = [];
function logAfterRollLine(msg) { if (!logAfterRoll.length) queueMicrotask(flushAfterRoll); logAfterRoll.push(msg); }
function flushAfterRoll() { const q = logAfterRoll; logAfterRoll = []; q.forEach(m => logMsg(m)); }
// Run fn with the log held back, then write the first entry that matches head (an attack's or a cast's own block) first and
// the rest in their order: what the roll did (🎯 Worg is Incapacitated, a kept Heroic Inspiration...) reads after it, not above.
function logHeadFirst(head, fn) {
  const real = window.logMsg, held = [];
  // A roll made after the block was written (the caster's own save in their Fireball): its reminders (logAfterRollLine) stay with
  // its own line. Before that (an attack's roll, whose block is written last) they still follow the block, as below.
  let headIn = false;
  window.logMsg = (...m) => { held.push(m); if (!headIn) { headIn = head.test(String(m[0])); return; } if (logAfterRoll.length && /d20[([]/.test(String(m[0]))) { m.after = logAfterRoll; logAfterRoll = []; } };
  try { return fn(); } finally {
    window.logMsg = real;
    const k = held.findIndex(m => head.test(String(m[0])));
    if (k > 0) held.unshift(held.splice(k, 1)[0]);
    held.forEach(m => { real(...m); (m.after || []).forEach(x => real(x)); });
  }
}

// --- MODALS ---
// onDismiss runs when the pop-up is closed by Escape or a click outside it (not by its own buttons), so a pop-up
// that a promise waits on can still answer then. Focus moves into the pop-up, and back to where it was on close when
// that place was reached by keyboard (after a click it goes to the page as before, so the battle keys work as they did).
let modalOpener = null, modalDismiss = null, modalPointerAt = 0, focusByKey = false;
document.addEventListener('pointerdown', () => { modalPointerAt = Date.now(); focusByKey = false; }, true);
document.addEventListener('focusin', () => { focusByKey = Date.now() - modalPointerAt > 500; }, true);
const MODAL_FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
// While the builder's new character is filled in, the questions that follow are numbered "Choice 1", "Choice 2"...
// and open with the focus on the dialog, so Enter never takes an option nobody read (NP-05). null the rest of the time.
let choiceSeq = null;
function openModal(title, html, onDismiss) {
  const wasOpen = $('modalOverlay').style.display === 'flex';
  if (!wasOpen) modalOpener = focusByKey ? document.activeElement : null;
  modalDismiss = onDismiss || null;
  const numbered = choiceSeq !== null && !wasOpen;
  if (numbered) title = `Choice ${++choiceSeq}: ${title}`;
  $('modalTitle').textContent = title;
  $('modalContent').innerHTML = html;
  $('modalOverlay').style.display = 'flex';
  const first = $('modalContent').querySelector(MODAL_FOCUSABLE);
  (numbered ? $('modalBox') : first || $('modalBox')).focus();
}
function closeModal() {
  modalDismiss = null;
  $('modalOverlay').style.display = 'none';
  $('modalContent').innerHTML = '';
  const back = modalOpener; modalOpener = null;
  if (back && back.isConnected && back !== document.body && back.focus) back.focus();
}
function dismissModal() {
  const f = modalDismiss; modalDismiss = null;
  if (f) { try { f(); } catch (e) { console.error(e); } }
  if ($('modalOverlay').style.display === 'flex') closeModal();
}
// While the pop-up is open, Tab and Shift+Tab go round its own controls and never reach the page behind it.
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || $('modalOverlay').style.display !== 'flex') return;
  const box = $('modalBox'), f = [...box.querySelectorAll(MODAL_FOCUSABLE)].filter(n => n.getClientRects().length), a = document.activeElement;
  if (!f.length) { e.preventDefault(); box.focus(); return; }
  if (!box.contains(a) || a === box || a === (e.shiftKey ? f[0] : f[f.length - 1])) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
});
// Enter / Space press a clickable dot or name drawn as role="button" (death saves, slots, trackers...). It is often redrawn
// by its own click, so the keyboard focus goes to its new copy (same onclick).
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.defaultPrevented || (e.key !== 'Enter' && e.key !== ' ') || !t.matches || !t.matches('[role="button"]:not(button):not([onkeydown])')) return;
  e.preventDefault();
  const oc = t.getAttribute('onclick'); t.click();
  if (!t.isConnected && oc) { const n = document.querySelector(`[onclick="${CSS.escape(oc)}"]`); if (n) n.focus(); }
});
