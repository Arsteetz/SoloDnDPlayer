// =====================================================================
// MULTICLASSING (2024 PHB) on the character sheet.
// The rules side (each class's features at its own level, the multiclass spell slot table, per-class
// spellcasting, no stacking) is engine/features.js; this file is the sheet's part:
//   S.classLog   the class that took each character level (index 0 = level 1), or null for a character who has
//                only ever had one class (then everything works exactly as before: #charClass, #charSubclass and
//                the Level box are the whole story).
//   S.classSubs  the subclass of every class after the first ({ Fighter: 'Champion' }); the first class's is #charSubclass.
//   S.hitDiceBy  Hit Dice spent per die size ({ 10: 1, 6: 0 }) for a multiclass character; S.hitDiceUsed stays the total.
// A save carries d.classes = [{className, level, subClass}] (first class first, what engine/features.js reads) and
// d.classLog / d.classSubs / d.hitDiceBy. #charClass stays the first class and the Level box the total level.
// =====================================================================
const MC = (() => {
  // Multiclassing prerequisite: 13+ in the primary ability of every class you have and of the new one.
  // Each inner list is "one of these"; every inner list must be met (Monk: DEX and WIS; Fighter: STR or DEX).
  const PRIMARY = { Barbarian: [['str']], Bard: [['cha']], Cleric: [['wis']], Druid: [['wis']], Fighter: [['str', 'dex']], Monk: [['dex'], ['wis']],
    Paladin: [['str'], ['cha']], Ranger: [['dex'], ['wis']], Rogue: [['dex']], Sorcerer: [['cha']], Warlock: [['cha']], Wizard: [['int']] };
  // What a class gives when it is not your first class (2024 PHB). skill: how many skills to pick; any: from every skill.
  const PROFS = {
    Barbarian: { text: 'Shields; Martial weapons' },
    Bard: { text: 'Light armor; one skill of your choice; one Musical Instrument of your choice', skill: 1, any: true },
    Cleric: { text: 'Light and Medium armor; Shields' },
    Druid: { text: 'Light armor; Shields' },
    Fighter: { text: 'Light and Medium armor; Shields; Martial weapons' },
    Monk: { text: 'none' },
    Paladin: { text: 'Light and Medium armor; Shields; Martial weapons' },
    Ranger: { text: 'Light and Medium armor; Shields; Martial weapons; one skill from the Ranger list', skill: 1 },
    Rogue: { text: "Light armor; one skill from the Rogue list; Thieves' Tools", skill: 1 },
    Sorcerer: { text: 'none' }, Warlock: { text: 'Light armor' }, Wizard: { text: 'none' }
  };
  const F = () => (window.SRDEngine && SRDEngine.features) || null;
  const first = () => ($('charClass') && $('charClass').value) || '';
  const pretty = a => String(a || '').toUpperCase();
  let quiet = 0;          // > 0: level-ups don't ask which class (the character creator builds one class)
  let castCls = null;     // the class a spell is being cast as (set around castSpell)
  let dropped = [];       // classes the last lowering of the level took away (their trackers go)

  // The class of each level 1..L. A log made for another first class (the Class box was changed) follows it.
  function logAt(L) {
    const f = first(), raw = Array.isArray(S.classLog) ? S.classLog.filter(c => typeof c === 'string' && c) : [];
    if (!raw.length || !f) return Array(Math.max(0, L)).fill(f);
    const was = raw[0], out = raw.slice(0, L).map(c => (c === was ? f : c));
    while (out.length < L) out.push(f);      // levels nobody gave out yet go to the first class (as engine/features.js does)
    return out;
  }
  const log = () => logAt(charLevel());
  const multi = () => { const l = log(); return l.some(c => c !== l[0]); };
  const levelOf = cls => log().filter(c => c === cls).length;
  const subOf = cls => (cls === first() ? ($('charSubclass') || {}).value || '' : ((S.classSubs || {})[cls] || ''));
  // [{className, level, subClass}] in the order the classes were taken.
  function classes() {
    const out = [];
    log().forEach(c => { const x = out.find(o => o.className === c); if (x) x.level++; else out.push({ className: c, level: 1, subClass: '' }); });
    out.forEach(o => { o.subClass = subOf(o.className); });
    return out;
  }
  // "Rogue 3 / Fighter 2" (empty for one class)
  const line = () => (multi() ? classes().map(c => `${c.className} ${c.level}`).join(' / ') : '');

  // ---------------- saves ----------------
  function gather(d) {
    if (!multi()) return d;
    d.classes = classes(); d.classLog = log(); d.classSubs = Object.assign({}, S.classSubs || {}); d.hitDiceBy = Object.assign({}, S.hitDiceBy || {});
    return d;
  }
  function apply(d) {
    dropped = [];
    S.classSubs = d && d.classSubs && typeof d.classSubs === 'object' ? Object.assign({}, d.classSubs) : {};
    S.hitDiceBy = d && d.hitDiceBy && typeof d.hitDiceBy === 'object' ? Object.assign({}, d.hitDiceBy) : {};
    S.classLog = null;
    if (!d) return;
    if (Array.isArray(d.classLog) && d.classLog.length) S.classLog = d.classLog.filter(c => typeof c === 'string' && c);
    else if (Array.isArray(d.classes)) {
      // a save that only has d.classes (a party member or a campaign copy): the first class's levels first, then the rest in order
      const list = d.classes.filter(c => c && c.className && (parseInt(c.level) || 0) > 0);
      if (list.length > 1) {
        const f = d.className || list[0].className, ordered = list.filter(c => c.className === f).concat(list.filter(c => c.className !== f));
        S.classLog = [].concat(...ordered.map(c => Array(Math.min(20, parseInt(c.level) || 1)).fill(c.className)));
        ordered.forEach(c => { if (c.className !== f && c.subClass && !S.classSubs[c.className]) S.classSubs[c.className] = c.subClass; });
      }
    }
    if (S.classLog && !S.classLog.some(c => c !== S.classLog[0])) S.classLog = null;
  }

  // ---------------- prerequisites and the level-up choice ----------------
  const qualifies = cls => (PRIMARY[cls] || []).every(g => g.some(a => abilScore(a) >= 13));
  function whyNot(cls, held) {
    const miss = [cls, ...held].filter(c => !qualifies(c));
    return miss.length ? `needs 13+ in ${miss.map(c => (PRIMARY[c] || []).map(g => g.map(pretty).join(' or ')).join(' and ') + ` (${c})`).join(', ')}` : '';
  }
  // Which class takes levels oldL+1..newL. Asked once per level-up when another class is open to you (or you already
  // have two); the class that took the last level is the first button. Returns the class.
  async function pickClassFor(oldL, newL) {
    const before = logAt(oldL), f = first();
    if (CLASSES[f] && CLASSES[f].sidekick) return f;          // a Tasha's sidekick keeps its one class
    const held = [...new Set(before)];
    const last = before[before.length - 1] || f;
    const news = Object.keys(CLASSES || {}).filter(c => !held.includes(c) && CLASSES[c] && CLASSES[c].hitDie && !CLASSES[c].sidekick && !whyNot(c, held));   // Tasha's sidekick classes aren't multiclassed
    let cls = last;
    const wasMulti = held.length > 1;
    if (!quiet && (wasMulti || news.length)) {
      const order = [last, ...held.filter(c => c !== last)];
      const lv = newL > oldL + 1 ? `levels ${oldL + 1}–${newL}` : `level ${newL}`;
      const choices = order.map(c => ({ name: `${c} ${before.filter(x => x === c).length + (newL - oldL)}`, text: `Keep going in ${c}.` }))
        .concat(news.map(c => ({ name: `${c} ${newL - oldL} (new class)`, text: `Multiclass into ${c}. You gain: ${PROFS[c] ? PROFS[c].text : 'its multiclass proficiencies'}. Saving throws stay those of your first class.` })));
      const i = await promptFeatureChoice({ name: `Character ${lv}: which class gets it?`, level: oldL + 1, choices });
      if (i >= 0) cls = i < order.length ? order[i] : news[i - order.length];
    }
    const next = before.concat(Array(Math.max(0, newL - oldL)).fill(cls));
    S.classLog = next.some(c => c !== next[0]) ? next : null;
    if (!held.includes(cls)) await addProfs(cls);
    return cls;
  }
  // Lowering the level takes the levels off the class(es) that gained them last.
  function lowered(oldL, newL) {
    const was = [...new Set(logAt(oldL))];
    if (Array.isArray(S.classLog)) S.classLog = S.classLog.slice(0, newL);
    const now = new Set(logAt(newL));
    dropped = was.filter(c => !now.has(c));
    // a class that is gone, or below level 3 again, loses its subclass (the first class's stays in #charSubclass, as before)
    Object.keys(S.classSubs || {}).forEach(c => { if (!now.has(c) || logAt(newL).filter(x => x === c).length < 3) delete S.classSubs[c]; });
    if (S.classLog && !S.classLog.some(c => c !== S.classLog[0])) S.classLog = null;
    return dropped;
  }
  // The multiclass proficiencies of a new class (a card under Features & Traits, and the skill it lets you pick).
  async function addProfs(cls) {
    const pr = PROFS[cls] || { text: 'see the class description' };
    let picked = [];
    if (pr.skill) {
      const opts = pr.any ? Object.keys(SKILLS) : ((CLASSES[cls] && CLASSES[cls].skillChoices && CLASSES[cls].skillChoices.options) || Object.keys(SKILLS));
      const got = await promptSkillChoices(pr.skill, opts, `Multiclass into ${cls}: ${pr.skill} skill`);
      if (got && got.length) { got.forEach(k => { S.skills[k] = true; }); picked = got; }
    }
    const name = `Multiclass: ${cls}`;
    if (!findTracker(name)) addResourceTracker({ name, desc: `Proficiencies from taking ${cls} as another class: ${pr.text}.${picked.length ? ` Skill: ${picked.map(k => NAMES[k] || k).join(', ')}.` : ''} Saving throws stay those of your first class.`, source: cls, minLevel: 1 });
    logMsg(`🔀 **Multiclass: ${cls}.** Proficiencies: ${pr.text}${picked.length ? ` (skill: ${picked.map(k => NAMES[k] || k).join(', ')})` : ''}. Hit Die d${(CLASSES[cls] || {}).hitDie || '?'}.`);
  }
  // Subclasses of the classes after the first, at their class level 3.
  async function promptSubclasses() {
    if (!multi()) return;
    for (const c of classes()) {
      if (c.className === first() || c.level < 3 || c.subClass) continue;
      const subs = (CLASSES[c.className] && CLASSES[c.className].subclasses) || [];
      if (!subs.length) continue;
      const i = await promptFeatureChoice({ name: `${c.className} Subclass`, level: 3, choices: subs.map(n => ({ name: n, text: `${subclassBlurb(n) ? subclassBlurb(n) + ' ' : ''}${c.className} subclass. Its features are added and applied automatically.` })) });
      if (i >= 0) { S.classSubs = S.classSubs || {}; S.classSubs[c.className] = subs[i]; logMsg(`🏅 **${c.className} subclass: ${subs[i]}**`); }
    }
  }
  // Ability Score Improvements: at each class's own ASI levels (Fighter 6 and 14, Rogue 10 too), keyed by the
  // character level they came at (so lowering the level undoes them as before). One class: the usual levels.
  const classAsi = c => [4, 8, 12, 16, 19].concat(c === 'Fighter' ? [6, 14] : c === 'Rogue' ? [10] : []);
  function asiPlan() {
    const n = {}, out = [];
    log().forEach((c, i) => { n[c] = (n[c] || 0) + 1; if (classAsi(c).includes(n[c])) out.push({ at: i + 1, epic: n[c] === 19, cls: c, classLevel: n[c] }); });
    return out;
  }
  // Class trackers of levels (or classes) you no longer have. One class: as before (its own and the species' by level).
  function lostTrackers(level, spName, className) {
    const lv = {}; log().forEach(c => { lv[c] = (lv[c] || 0) + 1; });
    const known = new Set([...Object.keys(lv), ...dropped]);
    return S.trackers.filter(t => {
      if (t.source === spName) return t.minLevel > level;
      if (t.source === className) return t.minLevel > (lv[className] || level);
      return known.has(t.source) && t.minLevel > (lv[t.source] || 0);
    }).map(t => t.name);
  }

  // ---------------- numbers: Hit Points, Hit Dice, tracker uses ----------------
  // 2024 fixed Hit Points: the first class's die in full at level 1, then each level's class average (half die + 1).
  function hitPointsBase() {
    const lg = log(); if (!lg.length || !CLASSES[lg[0]]) return null;
    return lg.reduce((t, c, i) => { const hd = (CLASSES[c] || CLASSES[lg[0]]).hitDie; return t + (i === 0 ? hd : Math.floor(hd / 2) + 1); }, 0);
  }
  // Hit Dice pools, biggest die first: [{ die, max, used }]
  function pools() {
    const by = {}; log().forEach(c => { const d = (CLASSES[c] || {}).hitDie || 8; by[d] = (by[d] || 0) + 1; });
    S.hitDiceBy = S.hitDiceBy || {};
    const out = Object.keys(by).map(Number).sort((a, b) => b - a).map(d => ({ die: d, max: by[d], used: Math.min(by[d], parseInt(S.hitDiceBy[d]) || 0) }));
    // Hit Dice spent without a die size (the campaign, an older save): count them on the biggest dice first
    let extra = Math.min(charLevel(), parseInt(S.hitDiceUsed) || 0) - out.reduce((t, p) => t + p.used, 0);
    for (const p of out) { if (extra <= 0) break; const k = Math.min(extra, p.max - p.used); if (k > 0) { p.used += k; S.hitDiceBy[p.die] = p.used; extra -= k; } }
    // ...and Hit Dice regained that way (a campaign rest) come back to the smallest dice first
    for (const p of [...out].reverse()) { if (extra >= 0) break; const k = Math.min(-extra, p.used); if (k > 0) { p.used -= k; S.hitDiceBy[p.die] = p.used; extra += k; } }
    return out;
  }
  const poolText = () => pools().map(p => `d${p.die} ${p.max - p.used}/${p.max}`).join(' · ');
  function spendDie(die) {
    const p = pools().find(x => x.die === die); if (!p || p.used >= p.max) return false;
    S.hitDiceBy[die] = p.used + 1; S.hitDiceUsed = (parseInt(S.hitDiceUsed) || 0) + 1;   // pools() above made the two agree
    return true;
  }
  function restoreDice() { S.hitDiceBy = {}; }
  // The level a tracker's uses scale with: its class's (or its subclass's class's) level; the character level for the rest.
  function trackerLevel(t) {
    const L = charLevel(); if (!multi() || !t || !t.source) return L;
    const lv = levelOf(t.source); if (lv) return lv;
    const sc = F() && F().SUBCLASSES && F().SUBCLASSES[t.source];
    const owner = (sc && sc.cls) || Object.keys(CLASSES || {}).find(c => (CLASSES[c].subclasses || []).includes(t.source));
    return owner && levelOf(owner) ? levelOf(owner) : L;
  }
  // scaleValue for a tracker ('pb' stays the character's Proficiency Bonus). One class: exactly scaleValue(spec).
  function scaleFor(t, spec) {
    if (!multi()) return scaleValue(spec);
    if (spec === 'pb') return profBonus();
    return scaleValue(spec, trackerLevel(t));
  }

  // ---------------- spell slots and spellcasting per class ----------------
  // Slots of all the classes (2024 Multiclass Spellcaster table). Pact Magic slots join the slots of their level with
  // .pact = how many of them are Pact slots (they come back on a Short Rest). One class: the sheet's own table, as before.
  // After the last levels of a casting class were taken away, a first class that casts nothing has no slots again.
  const droppedCaster = () => { const f = F(); return !!(f && f.casterOf && dropped.some(c => f.casterOf(c, ''))); };
  function setSlots() {
    const f = F(); if (!f || !f.spellSlotsFor) return false;
    const info = f.spellSlotsFor(classes());
    if (!info.slots && !info.pact) { if (droppedCaster()) { S.spellSlots = emptySlots(); S.pactSlots = false; renderSpellSlots(); return true; } return false; }
    if (!info.slots && info.pact) { setSlotsForClass('pact', levelOf('Warlock') || 1); return true; }
    const slots = emptySlots();
    info.slots.forEach((n, i) => { slots[i + 1].max = n; });
    if (info.pact) { slots[info.pact.level].max += info.pact.count; slots[info.pact.level].pact = info.pact.count; }
    for (let i = 1; i <= 9; i++) slots[i].used = Math.min((S.spellSlots[i] && S.spellSlots[i].used) || 0, slots[i].max);
    S.spellSlots = slots; S.pactSlots = false;
    renderSpellSlots();
    return true;
  }
  // [{cls, ability}] of the classes that cast spells
  function casting() {
    const f = F(); if (!f || !f.casterOf) return [];
    return classes().map(c => { const k = f.casterOf(c.className, c.subClass); return k ? { cls: c.className, ability: k.ability, type: k.type } : null; }).filter(Boolean);
  }
  // The spellcasting ability for the spell being cast (its class's), or null (then the sheet's Spellcasting Ability).
  function castAbility() { if (!castCls || !multi()) return null; const k = casting().find(c => c.cls === castCls); return k ? k.ability : null; }
  function withClass(cls, fn) { const was = castCls; castCls = cls || null; try { return fn(); } finally { castCls = was; } }
  // The first casting class's ability (for #spellAbility when the first class casts no spells).
  const firstCasterAbility = () => { const k = casting()[0]; return k ? k.ability : ''; };
  function setSpellClass(id, cls) { const s = S.spells.find(x => x.id === id); if (!s) return; if (cls) s.cls = cls; else delete s.cls; renderSpells(); saveData(); }
  function spellTag(s) {
    if (!multi()) return '';
    const cs = casting(); if (cs.length < 2) return '';
    return `<select class="mini-sel" title="The class this spell is cast as (its spellcasting ability, save DC and attack bonus)" onchange="MC.setSpellClass(${s.id}, this.value)">` +
      `<option value="">${esc(cs[0].cls)} (default)</option>` + cs.slice(1).map(c => `<option value="${esc(c.cls)}" ${s.cls === c.cls ? 'selected' : ''}>${esc(c.cls)}</option>`).join('') + '</select>';
  }

  // ---------------- what the sheet shows ----------------
  function render() {
    const el = $('classLine');
    if (el) {
      const m = multi();
      el.style.display = m ? '' : 'none';
      el.textContent = m ? classes().map(c => `${c.className} ${c.level}${c.subClass ? ` (${c.subClass})` : ''}`).join(' / ') : '';
    }
    const sp = $('spellByClass');
    if (sp) {
      const cs = multi() ? casting() : [];
      sp.style.display = cs.length > 1 ? '' : 'none';
      if (cs.length > 1) sp.innerHTML = cs.map(c => withClass(c.cls, () => `${esc(c.cls)} (${pretty(c.ability)}): DC <strong>${spellDC()}</strong>, attack <strong>${fmtMod(profBonus() + abilMod(c.ability) + (typeof spellAtkBonus === 'function' ? spellAtkBonus() : 0))}</strong>`)).join(' · ');
    }
  }

  // A spell cast as one of your classes uses that class's spellcasting ability (the Spells page's class picker).
  function wrapCast() {
    const orig = window.castSpell; if (typeof orig !== 'function' || orig._mc) return;
    const w = function (id, ...rest) { const s = (S.spells || []).find(x => x.id === id); return withClass(s && s.cls, () => orig.call(this, id, ...rest)); };
    w._mc = true; window.castSpell = w;
  }
  wrapCast();

  return {
    PRIMARY, PROFS, log, multi, classes, levelOf, line, gather, apply, qualifies, whyNot, pickClassFor, lowered, addProfs, promptSubclasses,
    asiPlan, classAsi, lostTrackers, droppedCaster, synced: () => { dropped = []; }, hitPointsBase, pools, poolText, spendDie, restoreDice, trackerLevel, scaleFor, setSlots, casting,
    castAbility, withClass, firstCasterAbility, setSpellClass, spellTag, render,
    quietly: async fn => { quiet++; try { return await fn(); } finally { quiet--; } }
  };
})();
window.MC = MC;
