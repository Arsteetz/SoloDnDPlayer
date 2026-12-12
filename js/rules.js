// =====================================================================
// RULES BROWSER: shows everything in data.js on one page, and checks
// the data for mistakes (the "Data Check" tab). Read-only: it never
// touches your saved character.
// =====================================================================

const RB_ABILS = ['str','dex','con','int','wis','cha'];
const RB_RECHARGES = { long: 'Long Rest', short: 'Short Rest', shortOne: '1 on Short Rest, all on Long Rest' };
const RB_EFFECT_TYPES = ['adv','dmgBonus','passiveBuff','jack','addNote','spellDC'];
const RB_TABS = [
  ['classes', '🛡️ Classes'], ['species', '🧬 Species'], ['backgrounds', '📜 Backgrounds'],
  ['skills', '🎯 Skills & Conditions'], ['slots', '✨ Spell Slots'], ['content', '📦 Content'], ['check', '🩺 Data Check']
];
let rbTab = (location.hash || '#classes').slice(1);

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const pb = level => 2 + Math.floor((level - 1) / 4);
const skillName = k => NAMES[k] || `❓${k}`;
const abil = a => (a || '').toUpperCase();

// --- Reading number specs the same way the app does (utils.js scaleValue) ---
// Returns { value, note } where note explains specs that depend on your ability scores.
function specAt(spec, level) {
  if (spec === undefined || spec === null || spec === '') return { value: null };
  if (typeof spec === 'number') return { value: spec };
  if (typeof spec === 'object') {
    let v = null;
    Object.keys(spec).map(Number).sort((a, b) => a - b).forEach(k => { if (level >= k) v = spec[k]; });
    return { value: v };
  }
  const s = String(spec).trim();
  if (/^-?\d+$/.test(s)) return { value: parseInt(s) };
  if (s === 'level') return { value: level };
  if (s === 'pb') return { value: pb(level) };
  if (s === 'halfUp') return { value: Math.ceil(level / 2) };
  if (s === 'halfDown') return { value: Math.floor(level / 2) };
  const m = s.match(/^(str|dex|con|int|wis|cha)(Mod|Raw)$/);
  if (m) return { value: null, note: `${abil(m[1])} mod${m[2] === 'Mod' ? ' (min 1)' : ''}` };
  const mult = s.match(/^(\d+)\s*\*\s*level$/);
  if (mult) return { value: parseInt(mult[1]) * level };
  return { value: null, note: `unknown: "${s}"`, bad: true };
}

// "2 → 3 at L3 → 4 at L6" for a level table, or a plain description.
function specText(spec) {
  if (spec === undefined || spec === null || spec === '') return '';
  if (typeof spec === 'object') {
    return Object.keys(spec).map(Number).sort((a, b) => a - b)
      .map((k, i) => i === 0 && k <= 1 ? `${esc(spec[k])}` : `${esc(spec[k])} at L${k}`).join(' → ');
  }
  const s = String(spec);
  return { level: '= level', pb: '= proficiency bonus', halfUp: '= half level (round up)', halfDown: '= half level (round down)' }[s]
    || (/^\d+\*level$/.test(s.replace(/\s/g, '')) ? `= ${s.replace(/\s/g, '').replace('*level', '')} × level` : esc(s).replace(/Mod$/, ' mod (min 1)').replace(/Raw$/, ' mod'));
}

function rollAt(t, level) {
  if (!t) return '';
  if (typeof t === 'object') t = specAt(t, level).value;
  return String(t ?? '').replace(/HALFUP/g, Math.ceil(level / 2)).replace(/HALFDOWN/g, Math.floor(level / 2)).replace(/LEVEL/g, level).replace(/PB/g, pb(level));
}

function rechargeAt(rc, level) {
  if (!rc) return '';
  if (typeof rc === 'object') rc = specAt(rc, level).value;
  return RB_RECHARGES[rc] || `❓${esc(rc)}`;
}

// "check_str" -> "STR checks", "weapon_str" -> "STR weapon attacks"
function targetText(t) {
  const [kind, a] = String(t || '').split('_');
  return esc({ check: `${abil(a)} checks`, save: `${abil(a)} saves`, weapon: `${abil(a)} weapon attacks`, skill: skillName(a) }[kind] || t);
}

function effectText(e) {
  switch (e.type) {
    case 'adv': return `Advantage on ${targetText(e.target)}`;
    case 'dmgBonus': return `Bonus damage on ${targetText(e.target)}: ${specText(e.value ?? e.formula)}`;
    case 'passiveBuff': return `+${abil(e.mod)} mod to ${esc(skillName((e.target || '').replace('skill_', '')))}`;
    case 'jack': return 'Jack of All Trades (half PB to unproficient checks)';
    case 'addNote': return `Adds note: “${esc(e.value)}”`;
    default: return `❓ unknown effect ${esc(e.type)}`;
  }
}

// --- Search ---
function matches(...parts) {
  const q = $('search').value.trim().toLowerCase();
  if (!q) return true;
  return parts.some(p => JSON.stringify(p ?? '').toLowerCase().includes(q));
}

// --- Rendering ---
function chips(list) { return list.map(x => `<span class="chip">${x}</span>`).join(' '); }
function slotsAt(type, level, table) {
  if (Array.isArray(table) && table[level - 1]) return table[level - 1].map((n, i) => `L${i + 1}: ${n}`).join(' · ');   // a class's own table (Tasha's Spellcaster sidekick)
  if (type === 'pact') { const [n, l] = PACT_SLOTS[level - 1]; return `${n} × level ${l} (Pact)`; }
  const row = type === 'half' ? FULL_CASTER_SLOTS[Math.ceil(level / 2) - 1] : FULL_CASTER_SLOTS[level - 1];
  return row.map((n, i) => `L${i + 1}: ${n}`).join(' · ');
}

function featureRows(features, level) {
  return [...features].sort((a, b) => (a.level || 1) - (b.level || 1)).map(f => {
    const fl = f.level || 1;
    const unlocked = fl <= level;
    if ($('onlyUnlocked').checked && !unlocked) return '';
    const u = specAt(f.uses, level);
    const uses = f.uses === undefined ? '' :
      `<div><strong>${unlocked ? (u.value ?? u.note ?? '') : '—'}</strong>${f.pool ? ' <span class="chip">pool</span>' : ''}</div><div class="muted">${specText(f.uses)}</div>`;
    const roll = f.roll ? `<div><strong>${esc(rollAt(f.roll, level))}</strong></div>${typeof f.roll === 'object' ? `<div class="muted">${specText(f.roll)}</div>` : ''}` : '';
    const extras = [
      ...(f.effects || []).map(effectText),
      ...(f.toggleEffects || []).map(e => `When active: ${effectText(e)}`),
      ...(f.toggleEffects && !f.toggleEffects.length ? ['Has an Activate button (no automatic effects)'] : [])
    ];
    const choices = f.choices ? `<div class="muted" style="margin-top:4px;">Pick one when the feature is added:</div>` +  `<div class="choices">${f.choices.map(c =>
      `<div class="choice"><strong>${esc(c.name)}</strong>: ${esc(c.text)}${(c.effects || []).length ? `<div class="muted">${c.effects.map(effectText).join(' · ')}</div>` : ''}</div>`).join('')}</div>` : '';
    return `<tr class="${unlocked ? '' : 'locked'}">
      <td class="c">${fl}</td>
      <td><strong>${esc(f.name)}</strong>${extras.length ? `<div class="effects">${extras.map(x => `⚙️ ${x}`).join('<br>')}</div>` : ''}</td>
      <td>${uses}</td>
      <td>${rechargeAt(f.recharge, level) || (f.uses !== undefined ? 'Long Rest' : '')}${typeof f.recharge === 'object' ? `<div class="muted">changes with level</div>` : ''}</td>
      <td>${roll}</td>
      <td>${esc(f.text)}${choices}</td>
    </tr>`;
  }).join('');
}

const FEATURE_HEAD = '<tr><th>Lvl</th><th>Feature</th><th>Uses</th><th>Recharge</th><th>Roll</th><th>Description</th></tr>';

function renderClasses(level) {
  const html = Object.entries(CLASSES).filter(([n, c]) => matches(n, c)).map(([name, c]) => `
    <section class="card" id="class-${esc(name)}">
      <h2>${esc(name)} <span class="muted">d${c.hitDie} Hit Die</span></h2>
      <div class="facts">
        <div><span class="label">Saving throws</span>${chips(c.saves.map(abil))}</div>
        <div><span class="label">Spellcasting</span>${c.caster ? `${{ full: 'Full caster', half: 'Half caster', pact: 'Pact Magic' }[c.caster.type] || esc(c.caster.type)} (${abil(c.caster.ability)})<div class="muted">At L${level}: ${slotsAt(c.caster.type, level, c.caster.slots)}</div>` : '<span class="muted">None</span>'}</div>
        <div><span class="label">Skills</span>Choose ${c.skillChoices?.count ?? 0}: ${c.skillChoices ? chips(c.skillChoices.options.map(skillName)) : '—'}</div>
        <div><span class="label">Subclasses</span>${chips((c.subclasses || []).map(esc))}</div>
        <div><span class="label">Average HP at L${level}</span>${c.hitDie + (level - 1) * (Math.floor(c.hitDie / 2) + 1)} + CON mod × ${level}</div>
      </div>
      <table>${FEATURE_HEAD}${featureRows(c.features, level)}</table>
    </section>`).join('');
  return html || '<p class="muted">No classes match your search.</p>';
}

function renderSpecies(level) {
  const html = Object.entries(SPECIES).filter(([n, s]) => matches(n, s)).map(([name, s]) => `
    <section class="card">
      <h2>${esc(name)} <span class="muted">${esc(s.size)}</span></h2>
      <div class="facts">
        <div><span class="label">Speed</span>${esc(s.speed)}</div>
        <div><span class="label">Senses</span>${esc(s.senses) || '<span class="muted">—</span>'}</div>
        ${s.hpPerLevel ? `<div><span class="label">Bonus HP</span>+${s.hpPerLevel} per level (+${s.hpPerLevel * level} at L${level})</div>` : ''}
        ${s.saveAdv ? `<div><span class="label">Save advantage</span>${chips(s.saveAdv.map(abil))} <span class="muted">(automatic)</span></div>` : ''}
        ${s.skillChoice ? `<div><span class="label">${esc(s.skillChoice.label)}</span>Choose ${s.skillChoice.count}: ${chips(s.skillChoice.options.map(skillName))}</div>` : ''}
      </div>
      <p>${esc(s.traits)}</p>
      ${(s.trackers || []).length ? `<table>${FEATURE_HEAD}${featureRows(s.trackers, level)}</table>` : ''}
    </section>`).join('');
  return html || '<p class="muted">No species match your search.</p>';
}

function renderBackgrounds() {
  const rows = Object.entries(BACKGROUNDS).filter(([n, b]) => matches(n, b)).map(([name, b]) => `
    <tr><td><strong>${esc(name)}</strong></td><td>${chips(b.abilities.map(abil))}</td><td>${chips(b.skills.map(skillName))}</td><td>${esc(b.feat)}</td><td>${esc(b.tool)}</td></tr>`).join('');
  return rows ? `<section class="card"><h2>Backgrounds</h2>
    <p class="muted">Each background gives +2/+1 or +1/+1/+1 among its three abilities (you apply these yourself), two skills, an origin feat and a tool.</p>
    <table><tr><th>Background</th><th>Ability scores</th><th>Skills</th><th>Origin feat</th><th>Tool</th></tr>${rows}</table></section>`
    : '<p class="muted">No backgrounds match your search.</p>';
}

function renderSkills() {
  const skillRows = Object.entries(SKILLS).filter(([k, a]) => matches(k, NAMES[k], a)).map(([k, a]) => {
    const classes = Object.entries(CLASSES).filter(([, c]) => c.skillChoices?.options.includes(k)).map(([n]) => n);
    const bgs = Object.entries(BACKGROUNDS).filter(([, b]) => b.skills.includes(k)).map(([n]) => n);
    const sp = Object.entries(SPECIES).filter(([, s]) => s.skillChoice?.options.includes(k)).map(([n]) => n);
    return `<tr><td><strong>${esc(NAMES[k])}</strong></td><td>${abil(a)}</td><td>${classes.join(', ')}</td><td>${[...bgs, ...sp].join(', ') || '<span class="muted">—</span>'}</td></tr>`;
  }).join('');
  const conds = CONDITIONS.filter(c => matches(c)).map(c => `<span class="chip">${esc(c.charAt(0).toUpperCase() + c.slice(1))}</span>`).join(' ');
  return `<section class="card"><h2>Skills</h2>
      <table><tr><th>Skill</th><th>Ability</th><th>Classes that can pick it</th><th>Backgrounds / species that give it</th></tr>${skillRows}</table></section>
    <section class="card"><h2>Abilities</h2>${chips(RB_ABILS.map(a => `${abil(a)} · ${ABILITY_NAMES[a]}`))}</section>
    <section class="card"><h2>Conditions</h2>${conds || '<span class="muted">None match.</span>'}
      <p class="muted" style="margin-top:8px;">Exhaustion is tracked separately (0 to 6): −2 per level to d20 Tests, −5ft Speed per level.</p></section>`;
}

function renderSlots(level) {
  const head = '<tr><th>Lvl</th><th>PB</th>' + [1,2,3,4,5,6,7,8,9].map(i => `<th>${i}</th>`).join('') + '<th>Half caster</th><th>Pact Magic</th></tr>';
  const rows = FULL_CASTER_SLOTS.map((row, i) => {
    const L = i + 1;
    const half = FULL_CASTER_SLOTS[Math.ceil(L / 2) - 1];
    const [pn, pl] = PACT_SLOTS[i];
    return `<tr class="${L === level ? 'here' : ''}"><td class="c">${L}</td><td class="c">+${pb(L)}</td>` +
      [0,1,2,3,4,5,6,7,8].map(j => `<td class="c">${row[j] || '<span class="muted">·</span>'}</td>`).join('') +
      `<td>${half.map((n, j) => `${n}×L${j + 1}`).join(' ')}</td><td>${pn}×L${pl}</td></tr>`;
  }).join('');
  const casters = Object.entries(CLASSES).filter(([, c]) => c.caster).map(([n, c]) => `${esc(n)} (${c.caster.type}, ${abil(c.caster.ability)})`);
  return `<section class="card"><h2>Spell slots by character level</h2>
    <p class="muted">Columns 1 to 9 are full-caster slots. The highlighted row is your preview level. Casters: ${casters.join(' · ')}.</p>
    <table class="slots">${head}${rows}</table></section>`;
}

// --- DATA CHECK: finds mistakes in data.js that would break the app or confuse you. ---
function checkData() {
  const issues = [];   // { level: 'error'|'warn', where, msg }
  const err = (where, msg) => issues.push({ level: 'error', where, msg });
  const warn = (where, msg) => issues.push({ level: 'warn', where, msg });
  const validSkill = k => k in SKILLS;
  const validAbil = a => RB_ABILS.includes(a);

  const checkSpec = (where, spec) => {
    for (let L = 1; L <= 20; L++) {
      let r = specAt(spec, L);
      if (typeof r.value === 'string') r = specAt(r.value, L);   // a table entry can be a spec too ({1: 'pb'})
      if (r.bad) { err(where, `Can't read the number "${spec}".`); return; }
      if (r.value !== null && (!Number.isFinite(r.value) || r.value < 0)) { err(where, `Gives ${r.value} at level ${L}.`); return; }
    }
  };
  const checkRoll = (where, roll) => {
    for (let L = 1; L <= 20; L++) {
      const t = rollAt(roll, L);
      if (t && !/^(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i.test(t.replace(/\s/g, ''))) { err(where, `Roll "${t}" at level ${L} isn't valid dice.`); return; }
    }
  };
  const checkEffects = (where, list) => (list || []).forEach(e => {
    if (!RB_EFFECT_TYPES.includes(e.type)) err(where, `Unknown effect type "${e.type}".`);
    if (e.type === 'passiveBuff') {
      if (!validSkill((e.target || '').replace('skill_', ''))) err(where, `Effect targets unknown skill "${e.target}".`);
      if (!validAbil(e.mod)) err(where, `Effect uses unknown ability "${e.mod}".`);
    }
    if (e.type === 'adv' && !/^((check|save|attack)_(str|dex|con|int|wis|cha)|attack_spell|initiative)$/.test(e.target || '')) err(where, `Advantage target "${e.target}" isn't check_xxx, save_xxx, attack_xxx or initiative.`);
    if (e.type === 'dmgBonus') {
      if (!/^weapon_(str|dex|con|int|wis|cha)$/.test(e.target || '')) err(where, `Damage bonus target "${e.target}" isn't weapon_xxx.`);
      checkSpec(where + ' (damage bonus)', e.value ?? e.formula);
    }
    if (e.type === 'addNote' && !e.value) warn(where, 'Note effect has no text.');
  });
  const checkFeature = (where, f) => {
    if (!f.name) err(where, 'Feature has no name.');
    if (f.level !== undefined && !(Number.isInteger(f.level) && f.level >= 1 && f.level <= 20)) err(where, `Level ${f.level} is outside 1 to 20.`);
    if (!f.text && !f.choices) warn(where, 'No description text.');
    if (f.uses !== undefined) checkSpec(where + ' (uses)', f.uses);
    if (f.roll) checkRoll(where, f.roll);
    if (f.recharge !== undefined) {
      for (let L = 1; L <= 20; L++) {
        const rc = typeof f.recharge === 'object' ? specAt(f.recharge, L).value : f.recharge;
        if (rc !== null && !(rc in RB_RECHARGES)) { err(where, `Recharge "${rc}" isn't long, short or shortOne.`); break; }
      }
      if (f.uses === undefined) warn(where, 'Has a recharge but no uses.');
    }
    checkEffects(where, f.effects);
    checkEffects(where + ' (when active)', f.toggleEffects);
    (f.choices || []).forEach(c => {
      if (!c.name || !c.text) err(where, 'A choice is missing its name or text.');
      checkEffects(`${where} → ${c.name}`, c.effects);
    });
  };

  // Lists
  Object.entries(SKILLS).forEach(([k, a]) => {
    if (!validAbil(a)) err(`Skill ${k}`, `Uses unknown ability "${a}".`);
    if (!NAMES[k]) err(`Skill ${k}`, 'Has no display name in NAMES.');
  });
  RB_ABILS.forEach(a => { if (!ABILITY_NAMES[a]) err(`Ability ${a}`, 'Has no display name.'); });

  // Spell slot tables
  if (FULL_CASTER_SLOTS.length !== 20) err('Spell slots', `Full caster table has ${FULL_CASTER_SLOTS.length} rows, needs 20.`);
  if (PACT_SLOTS.length !== 20) err('Spell slots', `Pact Magic table has ${PACT_SLOTS.length} rows, needs 20.`);
  FULL_CASTER_SLOTS.forEach((row, i) => {
    if (row.length > 9) err('Spell slots', `Level ${i + 1} has more than 9 slot levels.`);
    if (i > 0) {
      const prev = FULL_CASTER_SLOTS[i - 1];
      if (row.reduce((a, b) => a + b, 0) < prev.reduce((a, b) => a + b, 0)) warn('Spell slots', `Level ${i + 1} has fewer total slots than level ${i}.`);
    }
  });
  PACT_SLOTS.forEach(([n, l], i) => { if (!(n >= 1 && l >= 1 && l <= 5)) err('Spell slots', `Pact Magic level ${i + 1} looks wrong: ${n} slots of level ${l}.`); });

  // Classes
  const seenFeature = {};
  Object.entries(CLASSES).forEach(([name, c]) => {
    const w = `Class ${name}`;
    if (![6, 8, 10, 12].includes(c.hitDie)) err(w, `Hit Die d${c.hitDie} isn't d6, d8, d10 or d12.`);
    // a Tasha's sidekick class (sidekick: true) gets its saves from a feature choice and has no subclasses
    if (c.sidekick) { if (!Array.isArray(c.saves) || c.saves.length > 2) err(w, 'A sidekick class lists at most 2 saving throw proficiencies.'); }
    else if (!Array.isArray(c.saves) || c.saves.length !== 2) err(w, 'Should have exactly 2 saving throw proficiencies.');
    (c.saves || []).forEach(a => { if (!validAbil(a)) err(w, `Unknown save "${a}".`); });
    if (c.caster) {
      if (!['full', 'half', 'pact'].includes(c.caster.type)) err(w, `Caster type "${c.caster.type}" isn't full, half or pact.`);
      if (!validAbil(c.caster.ability)) err(w, `Spellcasting ability "${c.caster.ability}" is unknown.`);
    }
    if (!c.skillChoices) warn(w, 'No skill choices.');
    else {
      c.skillChoices.options.forEach(s => { if (!validSkill(s)) err(w, `Skill choice "${s}" isn't a skill.`); });
      if (c.skillChoices.count > c.skillChoices.options.length) err(w, `Asks for ${c.skillChoices.count} skills but only lists ${c.skillChoices.options.length}.`);
    }
    if (!(c.subclasses || []).length && !c.sidekick) warn(w, 'No subclasses listed.');
    if (!(c.features || []).length) err(w, 'No features.');
    const names = {};
    (c.features || []).forEach(f => {
      checkFeature(`${w} → ${f.name}`, f);
      if (names[f.name]) warn(`${w} → ${f.name}`, 'Listed twice; the sheet only adds the first one.');
      names[f.name] = true;
      if (f.uses !== undefined) (seenFeature[f.name] = seenFeature[f.name] || []).push(name);
    });
  });

  // Species
  Object.entries(SPECIES).forEach(([name, s]) => {
    const w = `Species ${name}`;
    if (!/^\d+ft$/.test(s.speed || '')) warn(w, `Speed "${s.speed}" isn't like "30ft".`);
    if (!s.size) warn(w, 'No size.');
    if (!s.traits) warn(w, 'No traits text.');
    (s.saveAdv || []).forEach(a => { if (!validAbil(a)) err(w, `Save advantage on unknown ability "${a}".`); });
    if (s.skillChoice) {
      s.skillChoice.options.forEach(k => { if (!validSkill(k)) err(w, `Skill choice "${k}" isn't a skill.`); });
      if (!s.skillChoice.label) err(w, 'Skill choice has no label.');
    }
    (s.trackers || []).forEach(t => checkFeature(`${w} → ${t.name}`, t));
  });

  // Backgrounds
  Object.entries(BACKGROUNDS).forEach(([name, b]) => {
    const w = `Background ${name}`;
    if ((b.abilities || []).length !== 3) err(w, 'Should list 3 abilities.');
    (b.abilities || []).forEach(a => { if (!validAbil(a)) err(w, `Unknown ability "${a}".`); });
    if ((b.skills || []).length !== 2) warn(w, 'Should give 2 skills.');
    (b.skills || []).forEach(k => { if (!validSkill(k)) err(w, `Skill "${k}" isn't a skill.`); });
    if (!b.feat) warn(w, 'No origin feat.');
  });

  // Same tracker name in two places would merge when both apply (e.g. multiclass or species + class).
  Object.keys(seenFeature).forEach(f => {
    if (Object.values(SPECIES).some(s => (s.trackers || []).some(t => t.name === f))) warn(`Feature ${f}`, 'Same name as a species tracker; they would share one tracker.');
  });
  return issues;
}

function renderCheck() {
  const issues = checkData();
  const errors = issues.filter(i => i.level === 'error'), warns = issues.filter(i => i.level === 'warn');
  const counts = `${Object.keys(CLASSES).length} classes · ${Object.values(CLASSES).reduce((n, c) => n + c.features.length, 0)} class features · ${Object.keys(SPECIES).length} species · ${Object.keys(BACKGROUNDS).length} backgrounds · ${Object.keys(SKILLS).length} skills · ${CONDITIONS.length} conditions`;
  const list = issues.filter(i => matches(i)).map(i =>
    `<tr class="${i.level}"><td>${i.level === 'error' ? '❌ Error' : '⚠️ Warning'}</td><td>${esc(i.where)}</td><td>${esc(i.msg)}</td></tr>`).join('');
  return `<section class="card">
    <h2>Data check ${errors.length ? `<span class="bad">${errors.length} error${errors.length === 1 ? '' : 's'}</span>` : '<span class="good">no errors</span>'} ${warns.length ? `<span class="warnc">${warns.length} warning${warns.length === 1 ? '' : 's'}</span>` : ''}</h2>
    <p class="muted">Checked: ${counts}. Errors would break automation in the app (wrong skill keys, bad dice, unreadable numbers). Warnings are things that look odd but still work.</p>
    ${list ? `<table><tr><th>Type</th><th>Where</th><th>Problem</th></tr>${list}</table>` : '<p>✅ Everything in <code>js/data.js</code> looks consistent.</p>'}
  </section>`;
}

// --- Content packs (engine/content.js): what is loaded, its problems, and importing a JSON pack ---
const CP = () => (window.SRDEngine && SRDEngine.content) || null;
let rbImportMsg = '';
function renderContent() {
  const C = CP();
  if (!C) return `<section class="card"><h2>📦 Content packs</h2><p>The content-pack loader (<code>engine/content.js</code>) isn't available on this page.</p></section>`;
  const packs = C.packs().filter(p => matches(p.name, p.id));
  const rows = packs.map(p => {
    const counts = Object.entries(p.counts || {}).map(([k, n]) => `${n} ${k}`).join(', ') || 'nothing loaded';
    const probs = C.problems(p.id);
    const status = probs.some(x => x.level === 'error') ? `<span class="bad">${probs.length} problem${probs.length > 1 ? 's' : ''}</span>` : probs.length ? `<span class="warnc">${probs.length} warning${probs.length > 1 ? 's' : ''}</span>` : '<span class="good">OK</span>';
    const remove = p.from === 'imported' ? ` <button onclick="removePack('${esc(p.id)}')">Remove</button>` : '';
    return `<tr><td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.id)}${p.version ? ` · v${esc(p.version)}` : ''}${p.private ? ' · 🔒 private' : ''}</div></td><td>${p.from === 'imported' ? 'imported JSON' : 'file in modules/'}</td><td>${esc(counts)}</td><td>${status}${remove}</td></tr>`;
  }).join('');
  const probs = C.problems().filter(x => matches(x.pack, x.entry, x.message)).map(x =>
    `<tr class="${x.level === 'error' ? 'error' : 'warn'}"><td>${x.level === 'error' ? '❌ Error' : '⚠️ Warning'}</td><td>${esc(x.pack)}</td><td>${esc(x.type)}${x.entry ? `: ${esc(x.entry)}` : ''}</td><td>${esc(x.message)}</td></tr>`).join('');
  const missing = C.missingFiles ? C.missingFiles() : [];
  const items = Object.values((window.SRDEngine && SRDEngine.ITEMS) || {}).filter(x => matches(x.name, x.type, x.rarity, x.text))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(x => `<tr><td><strong>${esc(x.name)}</strong></td><td>${esc(x.type)}${x.attune ? ' · attunement' : ''}</td><td>${esc(x.rarity || '')}</td><td>${esc(x.text || '')}</td><td class="muted">${esc(x.pack || 'SRD')}</td></tr>`).join('');
  // Pack monsters only: the 330 SRD stat blocks (engine/monsters.js) are in the app's monster list, not here.
  const crN = cr => String(cr).includes('/') ? 1 / Number(String(cr).split('/')[1]) : Number(cr) || 0;
  const monsters = Object.entries((window.SRDEngine && SRDEngine.MONSTERS) || {}).filter(([, m]) => m.pack && matches(m.name, m.type, m.cr, m.pack))
    .sort(([, a], [, b]) => crN(a.cr) - crN(b.cr) || a.name.localeCompare(b.name))
    .map(([k, m]) => `<tr><td><strong>${esc(m.name)}</strong><div class="muted">${esc(k)}</div></td><td class="c">${esc(m.cr)}</td><td>${esc(m.size)} ${esc(m.type)}</td><td class="c">${esc(m.ac)}</td><td class="c">${esc(m.hp)}</td>
      <td>${(m.actions || []).map(a => `${esc(a.name)}${a.toHit !== undefined ? (a.autoHit ? ' auto-hit' : ` +${esc(a.toHit)}`) : ''}${a.save ? ` (DC ${esc(a.save.dc)} ${abil(a.save.abil)})` : ''}`).join(', ')}</td><td class="muted">${esc(m.pack)}</td></tr>`).join('');
  return `<section class="card">
    <h2>📦 Content packs</h2>
    <p class="muted">Feats, subclasses, classes, species, spells, magic items and monsters from other sources are added as packs: files listed in <code>modules/packs.js</code>, or JSON packs imported here. Every entry is checked; a broken one is skipped and listed below. See <code>modules/PACKS.md</code> for the format.</p>
    ${rows ? `<table><tr><th>Pack</th><th>Loaded from</th><th>Entries</th><th>Status</th></tr>${rows}</table>` : '<p>No packs loaded.</p>'}
    ${missing.length ? `<p class="bad">Listed in modules/packs.js but not found: ${missing.map(esc).join(', ')}</p>` : ''}
  </section>
  ${C.listed && C.listed().some(x => x.private) ? `<section class="card">
    <h2>🔒 Book packs</h2>
    <p class="muted">Packs made from books you own (<code>modules/private/</code>, <code>solo/tables-private.js</code>). The app starts with SRD content only; switch a pack on to use it in this browser. Reload the app's pages afterwards.</p>
    <table><tr><th>On</th><th>File</th></tr>${C.listed().filter(x => x.private).map(x => `<tr><td><input type="checkbox" ${x.on ? 'checked' : ''} onchange="SRDEngine.content.setEnabled('${esc(x.path)}', this.checked); rbImportMsg = '<p class=&quot;good&quot;>Saved. Reload the app pages to apply.</p>'; render();"></td><td><code>${esc(x.path)}</code></td></tr>`).join('')}</table>
  </section>` : ''}
  <section class="card">
    <h2>Developer tools</h2>
    <p class="muted">Shows the Adventure page's game seed and its JSON action console (for testing, or an LLM). Adding <code>?dev=1</code> to a page's address does the same, and <code>?dev=0</code> hides them again.</p>
    <label class="chk"><input type="checkbox" id="devToolsOn" ${(() => { try { return localStorage.getItem('soloDndDevTools') === '1'; } catch (e) { return false; } })() ? 'checked' : ''} onchange="try { localStorage.setItem('soloDndDevTools', this.checked ? '1' : '0'); } catch (e) {}"> Developer tools</label>
  </section>
  <section class="card">
    <h2>Import a JSON pack</h2>
    <p class="muted">Choose a <code>.json</code> pack file, or paste one below. It's checked, loaded, and kept in this browser for next time (the character sheet and the engine load it too).</p>
    <div class="rb-import"><input type="file" id="packFile" accept=".json,application/json" onchange="importPackFile(this)">
    <textarea id="packText" rows="5" style="width:100%;margin-top:6px;" placeholder='{ "id": "my-homebrew", "name": "My homebrew", "feats": { ... } }'></textarea>
    <button onclick="importPackText()">Import pack</button></div>
    ${rbImportMsg}
  </section>
  <section class="card">
    <h2>Problems ${probs ? '' : '<span class="good">none</span>'}</h2>
    ${probs ? `<table><tr><th>Type</th><th>Pack</th><th>Entry</th><th>Problem</th></tr>${probs}</table>` : '<p>✅ Every loaded pack checks out.</p>'}
  </section>
  <section class="card">
    <h2>Magic items</h2>
    ${items ? `<table><tr><th>Item</th><th>Type</th><th>Rarity</th><th>What it does</th><th>Pack</th></tr>${items}</table>` : '<p>No magic items loaded.</p>'}
  </section>
  <section class="card">
    <h2>Monsters from packs</h2>
    <p class="muted">These join the SRD monsters in the app's enemy list and the engine (spawn them by the slug under the name).</p>
    ${monsters ? `<table><tr><th>Monster</th><th>CR</th><th>Type</th><th>AC</th><th>HP</th><th>Actions</th><th>Pack</th></tr>${monsters}</table>` : '<p>No pack adds monsters.</p>'}
  </section>`;
}
function importResult(r) {
  const errs = (r.problems || []).filter(p => p.level === 'error'), n = Object.values(r.counts || {}).reduce((a, b) => a + b, 0);
  rbImportMsg = errs.some(p => p.type === 'pack')
    ? `<p class="bad">Not imported: ${errs.filter(p => p.type === 'pack').map(p => esc(p.message)).join('; ')}</p>`
    : `<p class="good">Imported ${n} entr${n === 1 ? 'y' : 'ies'}${r.problems.length ? `, with ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''} (listed below)` : ''}.</p>`;
  render();
}
function importPackText() { const C = CP(); const t = $('packText').value.trim(); if (C && t) importResult(C.importJSON(t)); }
function importPackFile(input) {
  const f = input.files && input.files[0], C = CP(); if (!f || !C) return;
  const rd = new FileReader(); rd.onload = () => importResult(C.importJSON(String(rd.result))); rd.readAsText(f);
}
function removePack(id) { const C = CP(); if (!C || !confirm(`Remove the imported pack "${id}"?`)) return; C.removeImported(id); rbImportMsg = `<p class="muted">Removed ${esc(id)}.</p>`; render(); }

function render() {
  const level = parseInt($('level').value) || 1;
  $('levelOut').textContent = level;
  const issues = checkData().filter(i => i.level === 'error').length;
  $('tabs').innerHTML = RB_TABS.map(([id, label]) =>
    `<button class="${rbTab === id ? 'active' : ''}" onclick="showTab('${id}')">${label}${id === 'check' && issues ? ` <span class="badge">${issues}</span>` : ''}</button>`).join('');
  const view = { classes: renderClasses, species: renderSpecies, backgrounds: renderBackgrounds, skills: renderSkills, slots: renderSlots, content: renderContent, check: renderCheck }[rbTab] || renderClasses;
  $('content').innerHTML = view(level);
}

function showTab(id) { rbTab = id; history.replaceState(null, '', '#' + id); render(); window.scrollTo(0, 0); }

window.addEventListener('hashchange', () => { rbTab = (location.hash || '#classes').slice(1); render(); });
render();
