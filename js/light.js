// =====================================================================
// LIGHT: lighting and obscurement in the Battle view (2024 rules)
// ---------------------------------------------------------------------
// Levels: bright, dim (lightly obscured), dark (darkness: seen only with
// Darkvision, Blindsight or Truesight) and heavy (fog or magical darkness:
// only Blindsight or Truesight). The engine's rules decide what that means
// (SRDEngine.rules.sightBlocker / d20Modifiers); this file only says how lit
// each creature is and who has which senses.
//   1. A picker on each foe card and party card (blank = the scene's light).
//   2. On the grid map you can paint light levels onto squares; a creature
//      stands in the brightest square it covers.
//   3. The scene light (top bar) covers everything else.
// Attack rolls then get the unseen attacker/target rule both ways, and spells
// that say "a creature you can see" refuse targets you can't see (same test
// as the engine).
// =====================================================================
(function () {
  if (!window.Battle) return;
  const B = window.Battle;
  const L = window.Light = {};
  const LEVELS = ['bright', 'dim', 'dark', 'heavy'];
  const ICON = { bright: '☀️', dim: '🌗', dark: '🌑', heavy: '🌫️' };
  const LABEL = { bright: 'Bright light', dim: 'Dim light (lightly obscured)', dark: 'Darkness', heavy: 'Heavily obscured (fog, magical darkness)' };
  L.LEVELS = LEVELS; L.ICON = ICON; L.LABEL = LABEL;
  const store = () => P.light || (P.light = { scene: 'bright', who: {} });
  L.scene = () => store().scene || 'bright';
  L.setScene = v => { store().scene = LEVELS.includes(v) ? v : 'bright'; saveData(); B.render(); };

  // what x is: a foe object / foe id, or a party member id
  const foeOf = x => typeof x === 'object' && x && S.enemies.includes(x) ? x : S.enemies.find(e => String(e.id) === String(x)) || null;
  const isMember = x => typeof x === 'string' && typeof isMemberId === 'function' && isMemberId(x);
  // The creature's own setting ('' when it follows the map / scene).
  function own(x) {
    if (isMember(x)) return store().who[x] || '';
    const e = foeOf(x); return e ? (e.obscured && e.lightSet ? e.obscured : '') : '';
  }
  // The light a creature stands in.
  function level(x) {
    const o = own(x); if (o) return o;
    if (window.BattleMap && BattleMap.active() && BattleMap.lightAt) {
      const key = isMember(x) ? x : (foeOf(x) ? 'e:' + foeOf(x).id : null);
      const m = key ? BattleMap.lightAt(key) : null; if (m) return m;
    }
    return L.scene();
  }
  L.level = level; L.own = own;
  L.set = (x, v) => {
    v = LEVELS.includes(v) ? v : '';
    if (isMember(x)) { if (v) store().who[x] = v; else delete store().who[x]; }
    else { const e = foeOf(x); if (!e) return; if (v) { e.obscured = v; e.lightSet = true; } else { delete e.lightSet; e.obscured = level(e); } }
    saveData(); B.render();
  };
  // keep e.obscured current for anything that reads it directly (the engine's rules, the fight report)
  function refreshFoes() { S.enemies.forEach(e => { if (!e.lightSet) { const v = level(e); if (v === 'bright') delete e.obscured; else e.obscured = v; } }); }
  L.refresh = refreshFoes;

  function senses(x) {
    if (isMember(x)) {
      // the Senses box, plus what features give (Blindsight, Truesight, Devil's Sight)
      const feat = window.FX && FX.sensesOf ? FX.sensesOf(x).join(', ') : '';
      const act = x === P.activeId, d = act ? null : memberData(memberById(x) || {}) || {};
      const box = act ? (($('charSenses') && $('charSenses').value) || '') : d.senses || '';
      // the species' Darkvision (js/data.js) counts even when the Senses box was left empty (a character made without the Species box)
      const sp = typeof SPECIES !== 'undefined' ? SPECIES[act ? ($('charRace') || {}).value : d.race] : null, own = sp && /darkvision/i.test(sp.senses || '') && !/darkvision/i.test(box) ? sp.senses : '';
      return [box, own, feat].filter(Boolean).join(', ');
    }
    const e = foeOf(x); if (!e) return '';
    if (e.senses) return e.senses;
    const M = window.SRDEngine && SRDEngine.MONSTERS; const k = String(e.slug || e.monster || ''); const m = M && (M[k] || M[k.replace(/^[a-z0-9]+:/i, '')]);   // "srd:goblin-warrior" is "goblin-warrior"
    return (m && m.senses) || '';
  }
  L.senses = senses;
  // Fields to add to a rules creature: name, senses, obscured (never 'bright').
  L.of = x => {
    if (x === null || x === undefined) return {};
    const id = typeof x === 'object' ? x.id : x;
    const memberish = isMember(String(id));
    const key = memberish ? String(id) : x;
    const name = memberish ? memberName(memberById(String(id)) || {}) : (foeOf(x) || {}).name;
    const v = level(key);
    const magic = v === 'heavy' && (memberish ? !!(store().magic || {})[String(id)] : !!(foeOf(x) || {}).magicDark);      // the Darkness spell (js/spellfx.js)
    return { name, senses: senses(key), ...(v && v !== 'bright' ? { obscured: v } : {}), ...(magic ? { magicDark: true } : {}) };
  };
  // A full rules creature for sight checks.
  function full(x) {
    const id = typeof x === 'object' && x ? x.id : x;
    if (isMember(String(id))) {
      const mid = String(id); const act = mid === P.activeId; const d = act ? null : memberData(memberById(mid) || {});
      return { id: mid, conditions: rulesConds(act ? S.conditions : (d && d.conditions) || {}), effects: effectsForRules(act ? S.effects : (d && d.effects) || []), ...L.of(mid) };
    }
    const e = foeOf(x); if (!e) return null;
    return { id: e.id, conditions: rulesConds(e.conditions || {}), effects: effectsForRules(e.effects || []), ...L.of(e) };
  }
  L.full = full;
  // Why viewer can't see target (null when it can).
  L.blocker = (viewer, target) => { const r = window.SRDEngine && SRDEngine.rules; if (!r || !r.sightBlocker) return null; const v = full(viewer), t = full(target); return v && t ? r.sightBlocker(v, t) : null; };
  // Spells that need a target you can see: same test as the engine (engine/core.js)
  const SIGHT_RE = /\b(creature|target|humanoid|beast|undead|ally|allies|creatures)\b[^.]{0,60}\byou can see\b/i;
  L.needsSight = sp => {
    if (!sp) return false;
    const D = B.spellData ? B.spellData(sp) : null;
    const n = (D && D.needsSight) ?? sp.needsSight;
    if (n !== undefined) return !!n;
    return SIGHT_RE.test(String((D && D.text) || sp.desc || ''));
  };
  L.spellWhy = (armed, targetId) => {
    if (!armed || armed.kind !== 'spell') return null;
    const sp = S.spells.find(x => x.id === armed.id); if (!sp || !L.needsSight(sp)) return null;
    if (String(targetId) === String(P.activeId)) return null;
    const why = L.blocker(P.activeId, targetId);
    return why ? `${sp.name} needs a creature you can see: ${why}` : null;
  };

  // ---------- pickers ----------
  L.pickerHTML = (x, idAttr) => {
    const o = own(x), v = level(x);
    const call = isMember(x) ? `Light.set('${x}', this.value)` : `Light.set(${foeOf(x).id}, this.value)`;
    return `<select class="bt-light lt-${v}" onchange="${call}" title="Light where it stands: ${esc(LABEL[v])}${o ? '' : ' (from the ' + (window.BattleMap && BattleMap.active() ? 'map or scene' : 'scene') + ')'}">
      <option value="" ${o ? '' : 'selected'}>${ICON[v]} ${o ? 'Auto' : cap(v)}</option>${LEVELS.map(l => `<option value="${l}" ${o === l ? 'selected' : ''}>${ICON[l]} ${cap(l)}</option>`).join('')}</select>`;
  };
  L.sceneHTML = () => `<label class="muted bt-scene-light" title="Light for the whole scene (cards and map squares can override it)">💡 <select onchange="Light.setScene(this.value)">${LEVELS.map(l => `<option value="${l}" ${L.scene() === l ? 'selected' : ''}>${ICON[l]} ${cap(l)}</option>`).join('')}</select></label>`;
  L.badge = x => { const v = level(x); return v === 'bright' ? '' : `<span class="bt-intent lt-${v}" title="${esc(LABEL[v])}">${ICON[v]} ${cap(v)}</span>`; };
  // Before every draw: keep foes' obscured current.
  L.beforeDraw = refreshFoes;
})();
