// Character Creator and Sidekick creator: step-by-step screens in the page's dialog.
// Species → Class → Background → Abilities → Skills → Features → Equipment → Spells → Name.
// The rules are in tracker/build.js; this file only asks the questions.
/* global SPECIES, BACKGROUNDS, CLASSES, CLASS_BLURBS, SUBCLASS_BLURBS */
(function () {
  const T = window.Tracker, B = window.Build, E = window.SRDEngine, F = E.features;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const ICON = { Barbarian: '🪓', Bard: '🎻', Cleric: '✝️', Druid: '🌿', Fighter: '⚔️', Monk: '👊', Paladin: '🛡️', Ranger: '🏹', Rogue: '🗡️', Sorcerer: '🔥', Warlock: '👁️', Wizard: '📘',
    Dragonborn: '🐉', Dwarf: '⛏️', Elf: '🧝', Gnome: '🔧', Goliath: '🗻', Halfling: '🍀', Human: '🧑', Orc: '💪', Tiefling: '😈', Acolyte: '🙏', Criminal: '🦹', Sage: '📜', Soldier: '🎖️' };
  // a pack's class or species names its own emoji ("icon"); without one, a caster gets ✨, another class ⚔️, a species 👤
  const icon = n => { const C = CLASSES[n], S = SPECIES[n]; return ICON[n] || (C || S || {}).icon || (C ? (C.caster ? '✨' : '⚔️') : S ? '👤' : ''); };
  const STEPS = { species: 'Species', class: 'Class', background: 'Background', abilities: 'Abilities', skills: 'Skills', features: 'Features', equipment: 'Equipment', spells: 'Spells', name: 'Name' };

  let st = null;   // { b: the build, prev: sheet being levelled up (or null), steps, i, pool, assign, method, bonusMode, done }
  const b = () => st.b;
  const L = () => Math.max(1, Math.min(20, +b().level || 1));
  // Multiclass: every class of the build (B.partsOf), those that cast, and the one the Spells step shows (st.sc).
  const parts = () => B.partsOf(b()).map(p => Object.assign(p, { sub: p.level >= 3 ? p.sub : '' }));
  const casters = () => parts().filter(p => B.maxSpellLevel(p.cls, p.level, p.sub) > 0);
  const sv = () => { const cs = casters(); return cs[Math.min(st.sc || 0, cs.length - 1)] || parts()[0]; };
  // a class with a limit per school (Thaumaturge): each chosen school's picked level 1+ spells against its most
  const bySchool = (v = sv()) => B.schoolCaps(v.cls, v.sub, v.level, b().picks['Spell schools']).map(x => Object.assign(x, { n: v.src.spells.filter(n => (E.findSpell(n) || {}).school === x.school).length }));
  const nC = (v = sv()) => B.cantripCount(v.cls, v.level, v.sub, b().picks), nS = (v = sv()) => B.preparedCount(v.cls, v.level, v.sub);
  // the valid picks for a feature that makes you pick several (B.multiOf)
  const mine = m => [].concat(b().picks[m.key] || []).filter(x => m.options.some(o => o.name === x));
  // At a level-up, only the choices not made before are asked; st.all shows the earlier ones too, to change one.
  const before = () => (st.prev && st.prev.build && st.prev.build.picks) || {}, ask = () => !st.prev || st.all;
  const askChoices = () => B.choicesOf(b()).filter(c => ask() || (!c.fixed && !c.options.some(o => o.name === before()[c.name])));
  const askMulti = () => B.multiOf(b()).filter(m => ask() || [].concat(before()[m.key] || []).filter(x => m.options.some(o => o.name === x)).length < m.count);
  const askHuman = () => b().species === 'Human' && (ask() || !st.prev.build.originFeat);
  // The Features step asks one feature at a time: its pages are the feature names (a feature's several picks share one page), then Human Versatile.
  const VERSATILE = 'Versatile';
  // a fixed (choiceFrom) feature only shows a pick made elsewhere (Tapestry's Thread reads Spell schools): it shares that pick's page
  const pageOf = c => (c.fixed && (B.multiOf(b()).find(m => m.key === c.from.key) || {}).name) || c.name;
  const fPages = () => [...new Set(askChoices().map(pageOf).concat(askMulti().map(m => m.name)))].concat(askHuman() ? [VERSATILE] : []);
  const fPage = () => { const ps = fPages(); st.fi = Math.max(0, Math.min(st.fi || 0, ps.length - 1)); return ps[st.fi]; };
  // ⓘ beside each spell opens its card (what it does) right below it; a phone has no hover for a title tooltip
  const spInfo = s => `<button class="chip info" data-c="spInfo" data-v="${esc(s.name)}" aria-pressed="${st.info === s.name}" aria-label="What ${esc(s.name)} does">ⓘ</button>`;
  const spCard = s => `<div class="spellCard"><div class="row"><b>${esc(s.name)}</b><button class="ghost small" data-c="spInfo" data-v="${esc(s.name)}">Close</button></div>
    <p class="small muted">${[s.level ? `Level ${s.level}` : 'Cantrip', s.school, s.castTimeText, s.range, s.components, (s.concentration ? 'Concentration, ' : '') + (s.duration || ''), s.ritual && 'Ritual'].filter(Boolean).map(esc).join(' · ')}</p>
    <p class="small">${esc(s.text || 'This spell has no description.')}</p></div>`;
  // a feature's spell pick (Magic Initiate, Fey-Touched, Pact of the Tome...): its options are spells, so they get the ⓘ too
  const spellOf = (m, o) => (/: spells( \d+)?$/.test(m.key) && E.SPELLS[E.spellSlug(o.name)]) || null;
  const hidden = () => !!st.prev && !st.all && (B.choicesOf(b()).some(c => !c.fixed) || B.multiOf(b()).length > 0) && !askChoices().length && !askMulti().length;

  // ---------- which steps apply ----------
  function steps() {
    const caster = casters().length > 0, ch = askChoices().length || askMulti().length || askHuman();
    if (st.only) return st.only;
    // abilities at a level-up: only with a new improvement, or points still to spend
    const asiNew = st.prev && (B.asiTotal(b()) > B.asiTotal(st.prev.build) || asiPoints() > Object.values(b().asi || {}).reduce((a, n) => a + n, 0));
    if (st.prev) return ['class'].concat(asiNew ? ['abilities'] : [], ch ? ['features'] : [], caster ? ['spells'] : []);
    return ['species', 'class', 'background', 'abilities', 'skills'].concat(ch ? ['features'] : [], ['equipment'], caster ? ['spells'] : [], ['name']);
  }
  const step = () => steps()[Math.min(st.i, steps().length - 1)];

  const card = (act, val, on, title, sub) => `<button class="pickcard" data-c="${act}" data-v="${esc(val)}" aria-pressed="${!!on}"><b>${icon(val) ? esc(icon(val)) + ' ' : ''}${esc(title || val)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</button>`;
  // A species: its facts as labels and its trait names; the one picked opens to the traits in full.
  const speciesCard = n => { const i = B.speciesInfo(n), on = b().species === n, pill = f => `<i class="pill">${esc(f)}</i>`;
    return `<button class="pickcard rich" data-c="species" data-v="${esc(n)}" aria-pressed="${on}" aria-expanded="${on}"><b>${esc(icon(n))} ${esc(n)}</b><span class="facts">${i.facts.map(pill).join('')}</span>` +
      (on ? (i.intro ? `<span>${esc(i.intro)}</span>` : '') + i.traits.map(t => `<span class="trait">${t.name ? `<b>${esc(t.name)}</b> ` : ''}${t.level > 1 ? pill('Level ' + t.level) + ' ' : ''}${esc(t.text)}${t.options.length ? `<em>Options: ${esc(t.options.join(', '))}</em>` : ''}</span>`).join('')
        : `<span>${esc(i.traits.map(t => t.name).filter(Boolean).join(' · '))}</span>`) + `</button>`; };
  // A background: skills and tool as labels and its feat's name; the one picked opens to the ability scores, what the feat does and the equipment.
  const bgCard = n => { const g = BACKGROUNDS[n], on = b().bg === n, ft = F.FEATS[g.feat] || F.FEATS[String(g.feat).replace(/ \(.*\)$/, '')] || {};   // "Magic Initiate (Cleric)" is Magic Initiate
    return `<button class="pickcard rich" data-c="bg" data-v="${esc(n)}" aria-pressed="${on}" aria-expanded="${on}"><b>${icon(n) ? esc(icon(n)) + ' ' : ''}${esc(n)}</b><span class="facts">${g.skills.map(k => T.SKILL_NAMES[k]).concat(g.tool || []).map(f => `<i class="pill">${esc(f)}</i>`).join('')}</span>` +
      (!on ? `<span>${esc(g.feat || '')}</span>` : `<span>Ability scores: ${esc(g.abilities.map(a => ABN[a]).join(', '))}</span>` +
        (g.feat ? `<span class="trait"><b>${esc(g.feat)}</b> <i class="pill">Origin feat</i> ${esc(String(ft.text || '').replace(/\s*\(pp?\. [^)]*\)/g, ''))}</span>` : '') +
        (g.kit ? `<span class="trait"><b>Equipment</b> ${esc(g.kit.items.map(([k, x]) => (k > 1 ? k + ' ' : '') + x).concat(g.kit.gp + ' GP').join(', '))}, or 50 GP</span>` : '')) + `</button>`; };
  // A picker's cards under a heading per book, with a search box (name and text(n)) once the list is long.
  const grouped = (TABLE, text, cardOf, noun) => { const all = Object.keys(TABLE), q = (st.q || '').toLowerCase(), groups = {};
    all.filter(n => !q || `${n} ${text(n)}`.toLowerCase().includes(q)).forEach(n => { (groups[TABLE[n].pack || ''] = groups[TABLE[n].pack || ''] || []).push(n); });
    const gs = Object.keys(groups);
    return (all.length > 12 ? `<input id="crQ" placeholder="Search ${noun}" value="${esc(st.q || '')}" data-in="q" aria-label="Search ${noun}">` : '') +
      (gs.map(g => (g || gs.length > 1 ? `<h3>${esc(g || 'Basic rules (SRD)')}</h3>` : '') + groups[g].map(cardOf).join('')).join('') || `<p class="muted">No ${noun} match.</p>`); };
  const chip = (act, val, on, label, extra = '') => `<button class="chip ${on ? 'on' : ''}" data-c="${act}" data-v="${esc(val)}" aria-pressed="${!!on}" ${extra}>${esc(label || val)}</button>`;

  // ---------- the screens ----------
  const screens = {
    species: () => `<p class="muted small">Your species sets Speed, senses and a few traits. Tap one to read its traits.</p>` +
      grouped(SPECIES, n => `${SPECIES[n].traits} ${SPECIES[n].senses}`, speciesCard, 'species'),

    class: () => {
      const C = CLASSES[b().cls], ps = C ? parts() : [], was = st.prev ? B.partsOf(st.prev.build) : [], lv = n => (was.find(p => p.cls === n) || {}).level || 0;
      // a level-up: which class takes the level. A new class needs 13 in the primary abilities (B.multiclassProblem).
      const to = n => { const why = lv(n) ? '' : B.multiclassProblem(st.prev.build, n);
        return `<button class="pickcard" data-c="mcTo" data-v="${esc(n)}" aria-pressed="${st.to === n}" ${why ? 'disabled' : ''}><b>${icon(n) ? esc(icon(n)) + ' ' : ''}${esc(n)}</b><span>${lv(n) ? `Level ${lv(n)} → ${lv(n) + 1}` : esc(why || CLASS_BLURBS[n] || CLASSES[n].desc || '')}</span></button>`; };
      const others = Object.keys(CLASSES).filter(n => !CLASSES[n].sidekick && !lv(n));
      // a level-up is one level at a time: the level is shown, not chosen
      return (st.prev ? `<p>Level <b id="crLevel">${L()}</b></p>` : `<label>Level <span class="stepper"><button data-c="lvl" data-v="-1" aria-label="Level down">−</button><b id="crLevel">${L()}</b><button data-c="lvl" data-v="1" aria-label="Level up">+</button></span></label>`) +
        (st.prev ? '' : Object.keys(CLASSES).filter(n => !CLASSES[n].sidekick).map(n => card('cls', n, b().cls === n, n, CLASS_BLURBS[n] || CLASSES[n].desc)).join('')) +
        (st.prev && hidden() ? `<p class="small muted">Your earlier choices carry over. <button class="small" data-c="all">Change earlier choices</button></p>` : '') +
        (st.prev && +st.prev.level < 20 ? `<h3>Which class takes this level?</h3>` + was.map(p => to(p.cls)).join('') +
          `<details data-d="mc" ${st.open.mc ? 'open' : ''}><summary>Add another class (multiclass)</summary><p class="small muted">You need 13 or more in the main ability of each class you have and of the new one. A new class gives fewer proficiencies than a first class.</p>${others.map(to).join('')}</details>` : '') +
        // a subclass is picked once, when its class reaches level 3: at a later level-up it is shown, not asked
        (ps.map(p => (was.some(w => w.cls === p.cls && w.level >= 3 && w.sub) ? `<p class="small">${ps.length > 1 ? esc(p.cls) + ' subclass' : 'Subclass'}: <b>${esc(p.sub)}</b></p>`
          : p.level >= 3 && (CLASSES[p.cls].subclasses || []).length ? `<h3>${ps.length > 1 ? esc(p.cls) + ' subclass' : 'Subclass'}</h3>` + CLASSES[p.cls].subclasses.map(n => card('sub', n, p.sub === n, n, SUBCLASS_BLURBS[n] || (F.SUBCLASSES[n] || {}).desc)).join('') : '')).join('')
          || (C ? `<p class="muted small">You choose a subclass at level 3.</p>` : ''));
    },

    background: () => `<p class="muted small">Your background gives two skills, an Origin feat, a tool and ability score increases. Tap one to read its feat and equipment.</p>` +
      grouped(BACKGROUNDS, n => { const g = BACKGROUNDS[n]; return `${g.skills.map(k => T.SKILL_NAMES[k]).join(' ')} ${g.feat} ${g.tool}`; }, bgCard, 'backgrounds'),

    abilities: () => {
      const fin = B.finalScores(b()), bg = BACKGROUNDS[b().bg] || { abilities: [] }, feats = b().feats || [], asiMax = asiPoints();
      const asiUsed = Object.values(b().asi || {}).reduce((a, n) => a + n, 0);
      let h = '';
      if (!st.prev) {
        h += `<div class="seg" role="group" aria-label="How to set scores">${[['array', 'Standard'], ['buy', 'Point buy'], ['roll', 'Roll'], ['manual', 'Manual']].map(([v, l]) => `<button data-c="method" data-v="${v}" aria-pressed="${st.method === v}">${l}</button>`).join('')}</div>`;
        if (st.method === 'buy') h += `<p class="small">Points left: <b>${B.PB_BUDGET - B.pointBuyCost(b().base)}</b> of ${B.PB_BUDGET}</p>`;
        if (st.method === 'roll') h += `<p class="small"><button class="small" data-c="rollScores">Roll 4d6, drop the lowest, six times</button> Rolled: <b>${st.pool.join(', ')}</b>. Or roll real dice and use Manual.</p>`;
        if (st.method === 'array') h += `<p class="small muted">Give each of 15, 14, 13, 12, 10, 8 to one ability. Picking a number swaps it with the ability that had it.</p>`;
      }
      h += T.ABILS.map(a => {
        const base = b().base[a]; let ctl;
        if (st.prev) ctl = `<b>${base + ((b().bgBonus || {})[a] || 0)}</b>`;
        else if (st.method === 'buy') ctl = `<span class="stepper"><button data-c="buy" data-a="${a}" data-v="-1" aria-label="${ABN[a]} down">−</button><b>${base}</b><button data-c="buy" data-a="${a}" data-v="1" aria-label="${ABN[a]} up">+</button></span>`;
        else if (st.method === 'manual') ctl = `<input type="number" class="narrow" min="3" max="18" value="${base}" data-ch="manual" data-a="${a}" aria-label="${ABN[a]} score">`;
        else ctl = `<select class="narrow" data-ch="assign" data-a="${a}" aria-label="${ABN[a]} score">${st.pool.map((v, i) => `<option value="${i}" ${st.assign[a] === i ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
        const bonus = ((b().bgBonus || {})[a] || 0), asi = ((b().asi || {})[a] || 0);
        return `<div class="res"><div><b>${ABN[a]}</b><small class="muted">${!st.prev && bonus ? `+${bonus} background ` : ''}${asi ? `+${asi} improvement` : ''}</small></div>
          <div class="row gap">${ctl}${asiMax ? `<span class="stepper"><span class="small muted">Improve</span><button data-c="asi" data-a="${a}" data-v="-1" aria-label="${ABN[a]} improvement down">−</button><button data-c="asi" data-a="${a}" data-v="1" aria-label="${ABN[a]} improvement up">+</button></span>` : ''}
          <span class="pill">${fin[a]} (${T.sign(T.mod(fin[a]))})</span></div></div>`;
      }).join('');
      if (asiMax) h += `<p class="small">Ability Score Improvements from levels: <b>${asiMax - asiUsed}</b> of ${asiMax} points left (use Improve − / + on each row; 20 is the limit).</p>`;
      if (B.asiTotal(b())) {
        // the engine's rules: level, ability and caster prerequisites, species, feats needed first, repeatable feats; epic boons at 19
        const sheet = B.derive(b(), st.prev || undefined), open = F.featOptions(sheet, L(), { epic: true }).map(f => f.name).filter(k => k !== 'Ability Score Improvement' && F.FEATS[k].cat !== 'origin' && (F.FEATS[k].repeatable || !feats.includes(k)) && B.featAllowed(b(), k)).sort();
        h += `<h3>Feats</h3><p class="small muted">A feat takes the place of one improvement (2 points).</p>` + feats.map(n => { const d = F.FEATS[n] || {}, opts = d.asi ? (d.asi.options || T.ABILS) : null;
          return `<div class="res"><div><b>${esc(n)}</b><p class="small muted">${esc(d.text || '')}</p></div><div class="row gap">${opts ? `<select class="narrow" data-ch="featAsi" data-f="${esc(n)}" aria-label="${esc(n)}: which ability goes up">${opts.map(a => `<option value="${a}" ${(b().featAsi || {})[n] === a ? 'selected' : ''}>+${d.asi.amount || 1} ${ABN[a]}</option>`).join('')}</select>` : ''}<button class="small ghost" data-c="featDel" data-v="${esc(n)}" aria-label="Remove ${esc(n)}">✕</button></div></div>`; }).join('');
        if (asiMax - asiUsed >= 2) h += `<label>Take a feat instead<select data-ch="featAdd"><option value="">Choose a feat…</option>${open.map(k => `<option>${esc(k)}</option>`).join('')}</select></label>`;
      }
      if (!st.prev && bg.feat) h += `<label>Origin feat from your background<select data-ch="bgFeat">${Object.keys(F.FEATS).filter(k => (F.FEATS[k].cat === 'origin' && B.featAllowed(b(), k)) || k === bg.feat).concat(F.FEATS[bg.feat] ? [] : [bg.feat]).sort().map(k => `<option ${(b().bgFeat || bg.feat) === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>`;
      if (!st.prev && bg.abilities.length) {
        h += `<h3>Background bonus (${esc(b().bg)})</h3><div class="seg" role="group" aria-label="Background bonus">
          <button data-c="bonusMode" data-v="21" aria-pressed="${st.bonusMode === '21'}">+2 and +1</button><button data-c="bonusMode" data-v="111" aria-pressed="${st.bonusMode === '111'}">+1 to all three</button>${st.method === 'manual' ? `<button data-c="bonusMode" data-v="none" aria-pressed="${st.bonusMode === 'none'}">No bonus</button>` : ''}</div>`;
        // Manual scores only (as in the desktop builder): the bonus may go to any ability instead of the background's three
        if (st.method === 'manual') h += `<label class="small"><input type="checkbox" data-ch="bonusFree" ${st.free ? 'checked' : ''}> Override the background: put +2 and +1 on any ability</label>`;
        if (st.bonusMode === '21') h += `<div class="grid2">${[2, 1].map(n => `<label>+${n} to<select data-ch="bonus" data-n="${n}">${(st.free ? T.ABILS : bg.abilities).map(a => `<option value="${a}" ${(b().bgBonus || {})[a] === n ? 'selected' : ''}>${ABN[a]}</option>`).join('')}</select></label>`).join('')}</div>`;
      }
      return h;
    },

    skills: () => {
      const C = CLASSES[b().cls], sp = SPECIES[b().species].skillChoice, bg = BACKGROUNDS[b().bg];
      const taken = k => bg.skills.includes(k);
      const group = (key, count, options, label) => `<h3>${esc(label)}: pick ${count} <span class="muted small">(${(b()[key] || []).length} picked)</span></h3><div class="chips">${options.map(k =>
        chip(key, k, (b()[key] || []).includes(k), T.SKILL_NAMES[k], taken(k) || (key === 'skillsSpecies' ? (b().skillsClass || []).includes(k) : (b().skillsSpecies || []).includes(k)) ? 'disabled' : '')).join('')}</div>`;
      return `<p class="small">From your background: <b>${bg.skills.map(s => T.SKILL_NAMES[s]).join(', ')}</b></p>` +
        group('skillsClass', C.skillChoices.count, C.skillChoices.options, b().cls) + (sp ? group('skillsSpecies', sp.count, sp.options, sp.label) : '');
    },

    features: () => { const pg = fPage(), n = fPages().length, chHtml = c => `<h3>${esc(c.name)} <span class="muted small">${esc(c.source || '')}</span></h3>` + (c.fixed
      ? `<p class="small">${c.options.length ? `<b>${esc(c.options[0].name)}</b>: ${esc(c.options[0].text || '')} ` : ''}<span class="muted">Your ${B.ordinal((c.from.index || 0) + 1)} pick in ${esc(c.from.key)}.</span></p>` :
        c.options.map(o => `<button class="pickcard" data-c="pick" data-f="${esc(c.name)}" data-v="${esc(o.name)}" aria-pressed="${b().picks[c.name] === o.name}"><b>${esc(o.name)}</b><span>${esc(o.text || '')}</span></button>`).join(''));
      return (n > 1 ? `<p class="small muted">Feature ${st.fi + 1} of ${n}</p>` : '') +
      (st.prev && !st.all ? `<p class="small muted">Only this level's new choices. <button class="small" data-c="all">Change earlier choices</button></p>` : '') + askChoices().filter(c => pageOf(c) === pg && !c.fixed).map(chHtml).join('') +
      askMulti().filter(m => m.name === pg).map(m => { const got = mine(m); return `<h3>${esc(/: expertise$/.test(m.key) ? (m.name === 'Expertise' ? m.name : m.name + ': Expertise') : m.key)}: pick ${m.count} <span class="muted small">(${got.length} picked) ${esc(m.source || '')}</span></h3>` + (m.ordered ? '<p class="small muted">In order: the 1st you tap is your primary, then 2nd, 3rd…</p>' : '') +
        (m.options[0].label ? `<div class="chips">${m.options.map(o => { const sp = spellOf(m, o), btn = `<button class="chip ${got.includes(o.name) ? 'on' : ''}" data-c="multi" data-k="${esc(m.key)}" data-v="${esc(o.name)}" aria-pressed="${got.includes(o.name)}">${esc(o.label)}${m.ordered && got.includes(o.name) ? ` (${B.ordinal(got.indexOf(o.name) + 1)})` : ''}</button>`;
          return sp ? `<span class="pick">${btn}${spInfo(sp)}</span>${st.info === sp.name ? spCard(sp) : ''}` : btn; }).join('')}</div>`
          : m.options.map(o => `<button class="pickcard" data-c="multi" data-k="${esc(m.key)}" data-v="${esc(o.name)}" aria-pressed="${got.includes(o.name)}"><b>${esc(o.name)}</b><span>${esc(o.text || '')}</span></button>`).join('')); }).join('') +
      askChoices().filter(c => pageOf(c) === pg && c.fixed).map(chHtml).join('') +
      (pg === VERSATILE ? `<h3>Versatile <span class="muted small">Human: an Origin feat</span></h3>` + Object.keys(F.FEATS).filter(k => F.FEATS[k].cat === 'origin' && B.featAllowed(b(), k))
        .map(k => card('originFeat', k, b().originFeat === k, k, F.FEATS[k].text)).join('') : ''); },

    equipment: () => {
      const kits = B.kitsOf(b().cls), bg = BACKGROUNDS[b().bg];
      const txt = k => (k.items.map(([q, n]) => q > 1 ? `${q} ${n}` : n).concat(k.gp ? [`${k.gp} GP`] : []).join(', '));
      return `<h3>${esc(b().cls)} starting equipment</h3>` + kits.map((k, i) => `<button class="pickcard" data-c="kit" data-v="${i}" aria-pressed="${(b().kit || 0) === i}"><b>Option ${'ABC'[i]}</b><span>${esc(txt(k))}</span></button>`).join('') +
        `<h3>${esc(b().bg)} equipment</h3>${bg.kit ? `<button class="pickcard" data-c="bgKit" data-v="A" aria-pressed="${b().bgKit !== 'gp'}"><b>Option A</b><span>${esc(txt(bg.kit))}</span></button>` : ''}
         <button class="pickcard" data-c="bgKit" data-v="gp" aria-pressed="${b().bgKit === 'gp' || !bg.kit}"><b>Option B</b><span>50 GP</span></button>
         <p class="muted small">Weapons become attacks, and armor and a Shield set your AC.</p>`;
    },

    spells: () => {
      const v = sv(), cls = v.cls, sub = () => v.sub, L = () => v.level, maxL = B.maxSpellLevel(cls, L(), sub()), cs = casters();
      // b.schools: the schools you limit the list to (a class whose list is "the spells of your chosen schools"); picked spells always stay visible
      const every = B.spellList(cls, sub(), maxL, b().picks['Spell schools'], L()), SCH = [...new Set(every.map(s => s.school).filter(Boolean))].sort(), lim = (b().schools || []).filter(x => SCH.includes(x));
      const all = lim.length ? every.filter(s => lim.includes(s.school) || v.src.cantrips.includes(s.name) || v.src.spells.includes(s.name)) : every, q = (st.q || '').toLowerCase(), always = B.alwaysPrepared(b());
      const list = lv => all.filter(s => s.level === lv && (!q || s.name.toLowerCase().includes(q)));
      const grp = (lv, key, title) => { const xs = list(lv), open = xs.find(s => s.name === st.info); return xs.length ? `<details data-d="lv${lv}" ${q ? 'data-q' : ''} ${q || open || (st.open['lv' + lv] ?? lv <= 1) ? 'open' : ''}><summary>${title} <span class="muted small">(${xs.filter(s => v.src[key].includes(s.name)).length} picked)</span></summary><div class="chips">${
        xs.map(s => `<span class="pick">${always.includes(s.name) ? chip('', s.name, true, s.name + ' ✓', 'disabled') : chip(key, s.name, v.src[key].includes(s.name), s.name)}${spInfo(s)}</span>${s === open ? spCard(s) : ''}`).join('')}</div></details>` : ''; };
      return (cs.length > 1 ? `<div class="seg" role="group" aria-label="Whose spells">${cs.map((x, i) => `<button data-c="sc" data-v="${i}" aria-pressed="${x.cls === cls}">${esc(x.cls)} ${x.level}</button>`).join('')}</div>` : '') +
        `<p class="small">${nC() ? `Cantrips: <b>${v.src.cantrips.length}/${nC()}</b> · ` : ''}Prepared spells: <b>${v.src.spells.length}/${nS()}</b>${always.length ? ` · Always prepared (✓): ${always.length}` : ''}</p>${bySchool().length ? `<p class="small">By school: ${bySchool().map(x => `${esc(x.school)} <b>${x.n}/${x.max}</b>`).join(' · ')}</p>` : ''}
        <div class="row gap"><input id="crQ" placeholder="Search spells" value="${esc(st.q || '')}" data-in="q" aria-label="Search spells"><button class="small" data-c="suggest">Suggest</button></div>
        <details data-d="schools" ${st.open.schools ?? lim.length ? 'open' : ''}><summary class="small">Only show some schools of magic${lim.length ? ` (${lim.length} on)` : ''}</summary><div class="chips">${SCH.map(x => chip('school', x, lim.includes(x), x)).join('')}</div></details>` +
        (nC() ? grp(0, 'cantrips', 'Cantrips') : '') + Array.from({ length: maxL }, (_, i) => grp(i + 1, 'spells', `Level ${i + 1}`)).join('');
    },

    name: () => { const c = B.derive(b()), o = b().origin || {}, sz = String((SPECIES[b().species] || {}).size || ''), tool = String((BACKGROUNDS[b().bg] || {}).tool || '');
      return `<label>Name<input id="crName" value="${esc(b().name || '')}" data-in="name" placeholder="Your hero's name"></label>
      <h3>Origin details</h3><div class="grid2">${/ or /i.test(sz) ? `<label>Size<select data-ch="origin" data-k="size">${sz.split(/\s*(?:,|\bor\b)\s*/i).filter(Boolean).map(x => `<option ${o.size === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>` : ''}
        ${/one kind|any one|of your choice|Gaming Set|Artisan's Tools|Musical Instrument/i.test(tool) ? `<label>Which tool (${esc(tool)})<input value="${esc(o.tool || '')}" data-in="origin" data-k="tool" placeholder="e.g. Dice Set, Smith's Tools, Lute"></label>` : ''}
        <label>Languages<input value="${esc(o.languages || '')}" data-in="origin" data-k="languages" placeholder="Common and two more"></label></div>
      <div class="card"><b>${esc(b().species)} ${esc(b().cls)}${c.subClass ? ` (${esc(c.subClass)})` : ''}, level ${L()}</b><p class="small">${esc(b().bg)} · ${c.maxHp} HP · AC ${c.ac} · Speed ${esc(c.speed)}</p>
      <p class="small">${T.ABILS.map(a => `${a.toUpperCase()} ${c.stats[a]}`).join(' · ')}</p>
      <p class="small muted">Skills: ${Object.keys(c.skills).map(s => T.SKILL_NAMES[s]).join(', ')}</p>
      <p class="small muted">Attacks: ${c.weapons.map(w => w.name).join(', ') || 'none'}</p></div>`; },
  };

  // Why the current step can't be left yet ('' when it can).
  function problem() {
    const s = step(), C = CLASSES[b().cls];
    if (s === 'species' && !b().species) return 'Pick a species.';
    if (s === 'class') { if (!b().cls) return 'Pick a class.'; const no = parts().find(p => p.level >= 3 && (CLASSES[p.cls].subclasses || []).length && !p.sub); if (no) return parts().length > 1 ? `Pick a ${no.cls} subclass.` : 'Pick a subclass.'; }
    if (s === 'background' && !b().bg) return 'Pick a background.';
    if (s === 'abilities') {
      if (st.method === 'buy' && B.pointBuyCost(b().base) > B.PB_BUDGET) return 'You have spent more than 27 points.';
      if (Object.values(b().asi || {}).reduce((a, n) => a + n, 0) > asiPoints()) return 'Too many improvement points: lower one, or remove a feat.';
    }
    if (s === 'skills') {
      const sp = SPECIES[b().species].skillChoice;
      if (b().skillsClass.length !== C.skillChoices.count) return `Pick ${C.skillChoices.count} ${b().cls} skills.`;
      if (sp && b().skillsSpecies.length !== sp.count) return `Pick ${sp.count} skill for ${sp.label}.`;
    }
    // a feature page checks its own picks; the last page checks them all
    if (s === 'features') { const pg = fPage(), on = x => st.fi === fPages().length - 1 || x.name === pg;
      const miss = B.choicesOf(b()).find(c => on(c) && !c.fixed && !b().picks[c.name]); if (miss) return `Choose an option for ${miss.name}.`; const few = B.multiOf(b()).find(m => on(m) && mine(m).length < m.count); if (few) return `Pick ${few.count} for ${/: expertise$/.test(few.key) || !few.key.startsWith(few.name) ? few.name : few.key} (${mine(few).length} picked).`;
      if (on({ name: VERSATILE }) && b().species === 'Human' && !b().originFeat) return 'Choose an Origin feat.'; }
    if (s === 'spells') { const cs = casters().length ? casters() : [sv()], of = p => (cs.length > 1 ? p.cls + ' ' : '');
      for (const p of cs) { if (p.src.cantrips.length > nC(p)) return `Too many ${of(p)}cantrips.`; if (p.src.spells.length > nS(p)) return `Too many ${of(p)}prepared spells.`;
        const sl = B.schoolList(p.cls, p.sub) || {}, also = (sl.also || []).filter(n => p.src.cantrips.includes(n));
        if (sl.alsoCount != null && also.length > sl.alsoCount) return `Pick only ${sl.alsoCount} of ${sl.also.join(', ')} (${also.length} picked).`;
        const over = bySchool(p).find(x => x.n > x.max); if (over) return `Too many ${over.school} spells: ${over.n} of ${over.max}.`; } }
    return '';
  }

  function render(msg) {
    // the sections the person opened or closed stay that way (not those a search opened)
    $('dlgBody').querySelectorAll('[data-creator] details[data-d]:not([data-q])').forEach(d => { st.open[d.dataset.d] = d.open; });
    const all = steps(); st.i = Math.min(st.i, all.length - 1); const s = step(), last = st.i === all.length - 1 && !(s === 'features' && fPage() !== fPages().slice(-1)[0]);
    $('dlgBody').innerHTML = `<div class="creator" data-creator>
      <div class="row"><h2>${st.title}: ${STEPS[s]}</h2><span class="muted small">${st.i + 1}/${all.length}</span></div>
      <div class="bar"><span style="width:${(st.i + 1) / all.length * 100}%"></span></div>
      <div class="crBody">${screens[s]()}</div>
      <p class="miss" role="alert">${esc(msg || '')}</p>
      <div class="row crNav"><button class="ghost" data-c="cancel">Cancel</button><span class="row gap" style="margin:0">${st.i || (s === 'features' && st.fi) ? '<button data-c="back">Back</button>' : ''}<button class="primary" data-c="next">${last ? st.done : 'Next'}</button></span></div></div>`;
  }

  function setBonus() {   // default background bonus: +2 / +1 to the class's most important of the three
    const bg = BACKGROUNDS[b().bg]; if (!bg) return;
    const order = B.priorityOf(b().cls).filter(a => bg.abilities.includes(a));
    b().bgBonus = st.bonusMode === 'none' ? {} : st.bonusMode === '111' ? Object.fromEntries(bg.abilities.map(a => [a, 1])) : { [order[0]]: 2, [order[1]]: 1 };
  }
  function setPool(pool) {   // highest numbers to the class's most important abilities
    st.pool = pool; const order = B.priorityOf(b().cls), idx = pool.map((v, i) => i).sort((x, y) => pool[y] - pool[x]);
    st.assign = Object.fromEntries(order.map((a, i) => [a, idx[i]])); syncBase();
  }
  const syncBase = () => { T.ABILS.forEach(a => { b().base[a] = st.pool[st.assign[a]]; }); };
  const toggle = (xs, v, max) => { const i = xs.indexOf(v); if (i >= 0) xs.splice(i, 1); else if (xs.length < max) xs.push(v); };

  function click(el) {
    const c = el.dataset.c, v = el.dataset.v, a = el.dataset.a, C = CLASSES[b().cls];
    switch (c) {
      case 'cancel': $('dlg').close(); return;
      case 'back': if (step() === 'features' && st.fi > 0) { st.fi--; break; } st.i--; if (step() === 'features') st.fi = fPages().length - 1; break;
      case 'all': st.all = true; break;
      case 'next': { const p = problem(); if (p) return render(p); if (step() === 'features' && st.fi < fPages().length - 1) { st.fi++; break; } if (st.i === steps().length - 1) return finish(); st.i++; st.fi = 0; break; }
      case 'species': if (b().species === v) break; b().species = v; b().skillsSpecies = []; b().originFeat = ''; break;
      case 'cls': if (b().cls === v) break; b().cls = v; b().sub = ''; b().skillsClass = []; b().cantrips = []; b().spells = []; b().kit = 0; if (st.method !== 'manual' && st.method !== 'buy') setPool(st.pool); setBonus(); break;
      case 'sub': parts().find(p => (CLASSES[p.cls].subclasses || []).includes(v)).src.sub = v; break;
      case 'sc': st.sc = +v; break;
      // the level goes to that class: the other classes are as they were before this level-up
      case 'mcTo': { st.to = v; b().more = JSON.parse(JSON.stringify(st.prev.build.more || []));
        if (v !== b().cls) { let m = b().more.find(x => x.cls === v); if (!m) b().more.push(m = { cls: v, sub: '', level: 0, cantrips: [], spells: [] }); m.level++; } break; }
      case 'lvl': if (!st.prev) b().level = Math.max(1, Math.min(20, L() + +v)); break;
      case 'bg': if (b().bg === v) break; b().bg = v; b().bgFeat = ''; setBonus(); break;
      case 'method': st.method = v; if (v !== 'manual' && (st.free || st.bonusMode === 'none')) { st.free = false; st.bonusMode = '21'; setBonus(); } if (v === 'array') setPool(B.ARRAY.slice()); if (v === 'roll') setPool(st.rolled || B.ARRAY.slice()); if (v === 'buy') T.ABILS.forEach(k => { b().base[k] = Math.max(8, Math.min(15, b().base[k])); }); break;
      case 'rollScores': st.rolled = T.ABILS.map(() => { const r = [0, 0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6)).sort((x, y) => y - x); return r[0] + r[1] + r[2]; }); setPool(st.rolled); break;
      case 'buy': { const n = b().base[a] + +v; if (n >= 8 && n <= 15) b().base[a] = n; break; }
      case 'asi': { const cur = b().asi[a] || 0, n = cur + +v, used = Object.values(b().asi).reduce((x, y) => x + y, 0);
        if (n >= 0 && (+v < 0 || (used < asiPoints() && B.finalScores(b())[a] < 20))) b().asi[a] = n; break; }
      case 'featDel': b().feats = (b().feats || []).filter(n => n !== v); delete (b().featAsi || {})[v]; break;
      case 'bonusMode': st.bonusMode = v; setBonus(); break;
      case 'skillsClass': toggle(b().skillsClass, v, C.skillChoices.count); break;
      case 'skillsSpecies': toggle(b().skillsSpecies, v, SPECIES[b().species].skillChoice.count); break;
      case 'pick': b().picks[el.dataset.f] = v; break;
      case 'multi': { const m = B.multiOf(b()).find(x => x.key === el.dataset.k), got = mine(m); b().picks[m.key] = got.includes(v) ? got.filter(x => x !== v) : got.length < m.count ? got.concat(v) : got; break; }
      case 'originFeat': b().originFeat = v; break;
      case 'kit': b().kit = +v; break;
      case 'bgKit': b().bgKit = v; break;
      case 'school': b().schools = (b().schools || []).includes(v) ? b().schools.filter(x => x !== v) : (b().schools || []).concat(v); break;
      case 'cantrips': toggle(sv().src.cantrips, v, nC()); break;
      case 'spells': toggle(sv().src.spells, v, nS()); break;
      case 'spInfo': st.info = st.info === v ? '' : v; break;
      case 'suggest': { const p = sv(), ok = new Set(B.spellList(p.cls, p.sub, B.maxSpellLevel(p.cls, p.level, p.sub), b().picks['Spell schools'], p.level).map(s => s.name)), always = B.alwaysPrepared(b());
        (B.STAPLES[p.cls] || []).filter(n => ok.has(n) && !always.includes(n)).forEach(n => { const s = E.findSpell(n), xs = p.src[s.level ? 'spells' : 'cantrips'];
          if (!xs.includes(n)) toggle(xs, n, s.level ? nS() : nC()); }); break; }
      default: return;
    }
    if (c === 'next' || c === 'back') st.q = '';   // a search belongs to its step
    const y = $('dlg').scrollTop; render(); $('dlg').scrollTop = c === 'next' || c === 'back' ? 0 : y;
  }
  function change(el) {
    const a = el.dataset.a;
    if (el.dataset.ch === 'manual') b().base[a] = Math.max(3, Math.min(18, +el.value || 10));
    else if (el.dataset.ch === 'assign') { const other = T.ABILS.find(k => st.assign[k] === +el.value); st.assign[other] = st.assign[a]; st.assign[a] = +el.value; syncBase(); }
    else if (el.dataset.ch === 'bonus') { const n = +el.dataset.n, was = Object.keys(b().bgBonus).find(k => b().bgBonus[k] === n), o = 3 - n;
      const otherAb = Object.keys(b().bgBonus).find(k => b().bgBonus[k] === o);
      b().bgBonus = { [el.value]: n, [otherAb === el.value ? was : otherAb]: o }; }
    else if (el.dataset.ch === 'featAdd' && el.value) { const d = F.FEATS[el.value] || {}; b().feats = (b().feats || []).concat(el.value); if (d.asi) (b().featAsi = b().featAsi || {})[el.value] = (d.asi.options || T.ABILS)[0]; }
    else if (el.dataset.ch === 'featAsi') (b().featAsi = b().featAsi || {})[el.dataset.f] = el.value;
    else if (el.dataset.ch === 'bgFeat') b().bgFeat = el.value;
    else if (el.dataset.ch === 'origin') { (b().origin = b().origin || {})[el.dataset.k] = el.value; return; }
    else if (el.dataset.ch === 'bonusFree') { st.free = el.checked; if (st.free) st.bonusMode = '21'; setBonus(); }
    else return;
    render();
  }
  // Improvement points left to hand out: two per Ability Score Improvement level, less two per feat taken instead.
  const asiPoints = () => Math.max(0, B.asiTotal(b()) - (b().feats || []).length) * 2;
  function finish() {
    // a sidekick's spells: only the list changes
    const sheet = st.prev && st.prev.sidekick ? Object.assign({}, st.prev, { spells: B.spellRows(b().cantrips.concat(b().spells)), picked: { cantrips: b().cantrips, spells: b().spells } })
      : B.derive(b(), st.prev || undefined);
    $('dlg').close();
    st.onDone(sheet, sheet.sidekick || st.only ? null : B.ridersFor(b(), sheet));
  }

  const fresh = () => ({ species: '', cls: '', sub: '', level: 1, bg: '', base: Object.fromEntries(T.ABILS.map(a => [a, 10])), bgBonus: {}, asi: {}, picks: {}, skillsClass: [], skillsSpecies: [], originFeat: '', kit: 0, bgKit: 'A', cantrips: [], spells: [], name: '' });
  function start(o) {
    st = Object.assign({ i: 0, open: {}, method: 'array', bonusMode: '21', pool: B.ARRAY.slice(), assign: {}, prev: null, only: null }, o);
    if (!st.prev) setPool(st.pool);
    $('dlgBody').innerHTML = ''; render(); if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0;
  }
  const again = c => Object.assign(fresh(), JSON.parse(JSON.stringify(c.build)));

  // ---------- sidekick ----------
  let sk = null;
  function sidekickRender() {
    const q = (sk.q || '').toLowerCase(), xs = B.sidekickCreatures(sk.cls).filter(M => !q || M.name.toLowerCase().includes(q) || M.type.toLowerCase().includes(q));
    $('dlgBody').innerHTML = `<div data-sidekick><h2>Add a sidekick</h2>
      <p class="muted small">A creature joins you and takes levels in a sidekick class. ${esc(B.sidekickRule(sk.cls).text || '')}</p>
      <label>Class<select data-ch="skCls">${B.sidekickClasses().map(c => `<option ${sk.cls === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <div class="grid2"><label>Level<input type="number" min="1" max="20" value="${sk.level}" data-in="skLevel"></label><label>Name<input value="${esc(sk.name)}" placeholder="(the creature's)" data-in="skName"></label></div>
      <input placeholder="Search creatures" value="${esc(sk.q || '')}" data-in="skQ" id="skQ" aria-label="Search creatures">
      ${B.sidekickChoices(sk.cls, sk.level).map(f => `<label>${esc(f.name)}<select data-ch="skChoice" data-f="${esc(f.name)}">${f.choices.map(o => `<option ${sk.picks[f.name] === o.name ? 'selected' : ''} title="${esc(o.text || '')}">${esc(o.name)}</option>`).join('')}</select></label>`).join('')}
      <div id="skList">${xs.map(M => `<button class="pickcard" data-c="skPick" data-v="${esc(M.key)}"><b>${esc(M.name)}</b><span>CR ${esc(M.cr)} · ${esc(M.size)} ${esc(M.type)} · AC ${M.ac} · ${M.hp} HP${M.languages ? ' · ' + esc(M.languages) : ''}</span></button>`).join('') || '<p class="muted">No creature fits.</p>'}</div>
      <div class="row end"><button class="ghost" data-c="cancel">Cancel</button></div></div>`;
  }

  // What a sidekick is asked when it joins or levels up: new choices, Ability Score Improvements (+1 and +1, or the same twice for +2),
  // skills (at creation) and Expertise. sk.ans holds the answers; have: the skills it already has.
  function asksHtml(a, have, stats) {
    const ans = sk.ans, chk = (k, list, n) => `<fieldset><legend>${k === 'skills' ? 'Skills' : 'Expertise'}: pick ${n} (${ans[k].length} picked)</legend><div class="chips">${list.map(s => `<button class="chip ${ans[k].includes(s) ? 'on' : ''}" data-c="skAns" data-k="${k}" data-v="${s}" ${!ans[k].includes(s) && ans[k].length >= n ? 'disabled' : ''}>${esc(T.SKILL_NAMES[s] || s)}</button>`).join('')}</div></fieldset>`;
    return a.choices.map(f => `<label>${esc(f.name)}<select data-ch="skChoice" data-f="${esc(f.name)}">${f.choices.map(o => `<option ${sk.picks[f.name] === o.name ? 'selected' : ''} title="${esc(o.text || '')}">${esc(o.name)}</option>`).join('')}</select></label>`).join('')
      + Array.from({ length: a.asi }, (_, i) => `<fieldset><legend>Ability Score Improvement${a.asi > 1 ? ` ${i + 1}` : ''}: +1 and +1 (the same one twice for +2)</legend><div class="row gap">${[0, 1].map(j => `<select data-ch="skAsi" data-i="${i * 2 + j}"><option value="">—</option>${T.ABILS.map(x => `<option value="${x}" ${ans.asi[i * 2 + j] === x ? 'selected' : ''}>${x.toUpperCase()} ${stats ? stats[x] : ''}</option>`).join('')}</select>`).join('')}</div></fieldset>`).join('')
      + (a.skills ? chk('skills', a.skillOptions.filter(s => !have[s]), a.skills) : '')
      + (a.expertise ? chk('expertise', Object.keys(Object.assign({}, have, Object.fromEntries(ans.skills.map(s => [s, 1])))).filter(s => !(sk.exp || {})[s]), a.expertise) : '');
  }
  const answers = () => ({ picks: sk.picks, skills: sk.ans.skills, expertise: sk.ans.expertise, asi: sk.ans.asi.filter(Boolean).reduce((o, x) => Object.assign(o, { [x]: (o[x] || 0) + 1 }), {}) });
  // After the creature is picked: its asks (if any), then the sheet.
  function sidekickFinish() {
    const M = E.MONSTERS[sk.key], a = B.sidekickAsks(sk.cls, 0, +sk.level || 1), probe = B.sidekick(sk.key, Object.assign({}, sk, { picks: {} }));
    if (!a.choices.length && !a.asi && !a.skills && !a.expertise) return done();
    $('dlgBody').innerHTML = `<div data-sidekick><h2>${esc(sk.name || M.name)}: ${esc(sk.cls)} ${esc(sk.level)}</h2>${asksHtml(a, probe.skills, probe.stats)}
      <div class="row end gap"><button class="ghost" data-c="skBack">Back</button><button class="primary" data-c="skDone">Add sidekick</button></div></div>`;
    function done() { const sheet = B.sidekick(sk.key, Object.assign({}, sk, answers())); $('dlg').close(); sk.onDone(sheet, sheet.sidekick.riders || []); }
    sk.done = done;
  }
  function sidekickLevelRender() {
    const c = sk.c, a = B.sidekickAsks(c.className, +c.level, +c.level + 1);
    if (!a.choices.length && !a.asi && !a.expertise) return sk.finish();
    $('dlgBody').innerHTML = `<div data-sidekick><h2>${esc(c.name)}: level ${+c.level + 1}</h2>${asksHtml(a, c.skills || {}, c.stats)}
      <div class="row end gap"><button class="ghost" data-c="cancel">Cancel</button><button class="primary" data-c="skLevel">Level up</button></div></div>`;
  }

  document.addEventListener('click', ev => {
    const el = ev.target.closest('[data-c]'); if (!el || el.disabled) return;
    if (el.closest('[data-creator]')) return click(el);
    if (el.closest('[data-sidekick]')) {
      if (el.dataset.c === 'cancel') return $('dlg').close();
      if (el.dataset.c === 'skPick') { sk.key = el.dataset.v; B.sidekickChoices(sk.cls, sk.level).forEach(f => { sk.picks[f.name] = sk.picks[f.name] || f.choices[0].name; }); return sidekickFinish(); }
      if (el.dataset.c === 'skBack') return sidekickRender();
      if (el.dataset.c === 'skDone') return sk.done();
      if (el.dataset.c === 'skAns') { const k = el.dataset.k, v = el.dataset.v; sk.ans[k] = sk.ans[k].includes(v) ? sk.ans[k].filter(x => x !== v) : sk.ans[k].concat(v); return sk.c ? sidekickLevelRender() : sidekickFinish(); }
      if (el.dataset.c === 'skLevel') { B.sidekickLevel(sk.c, +sk.c.level + 1, answers()); $('dlg').close(); return sk.onDone(); }
    }
  });
  document.addEventListener('change', ev => { if (ev.target.closest('[data-creator]')) change(ev.target); else if (ev.target.dataset.ch === 'skCls') { sk.cls = ev.target.value; sk.picks = {}; sidekickRender(); } else if (ev.target.dataset.ch === 'skChoice') sk.picks[ev.target.dataset.f] = ev.target.value; else if (ev.target.dataset.ch === 'skAsi') sk.ans.asi[+ev.target.dataset.i] = ev.target.value; });
  document.addEventListener('input', ev => {
    const k = ev.target.dataset.in; if (!k) return;
    if (k === 'name') b().name = ev.target.value;
    else if (k === 'origin') (b().origin = b().origin || {})[ev.target.dataset.k] = ev.target.value;
    else if (k === 'skLevel') sk.level = ev.target.value; else if (k === 'skName') sk.name = ev.target.value;
    else if (k === 'q' || k === 'skQ') {   // redraw the list, keep typing
      if (k === 'q') { st.q = ev.target.value; render(); } else { sk.q = ev.target.value; sidekickRender(); }
      const i = $(k === 'q' ? 'crQ' : 'skQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length);
    }
  });

  window.Creator = {
    // A new hero from scratch. onDone(sheet, riders)
    open: onDone => start({ b: fresh(), title: 'New hero', done: 'Create hero', onDone }),
    // Level up a hero the creator made: new level, subclass at 3, improvements, new choices, spells.
    levelUp: (c, onDone) => { const nb = again(c); nb.level = Math.min(20, +c.level + 1); start({ b: nb, prev: c, to: nb.cls, title: 'Level up', done: 'Level up', onDone }); },
    // Change the cantrips and prepared spells only.
    spells: (c, onDone) => start({ b: c.sidekick ? Object.assign(fresh(), { cls: c.className, level: +c.level }, c.picked || {}) : again(c), prev: c, only: ['spells'], title: 'Spells', done: 'Save spells', onDone }),
    sidekick: (level, onDone) => { sk = { cls: B.sidekickClasses()[0], level: level || 1, name: '', q: '', picks: {}, ans: { asi: [], skills: [], expertise: [] }, onDone }; sidekickRender(); $('dlg').showModal(); $('dlg').scrollTop = 0; },
    // A sidekick's next level: its new choices, ASI and Expertise (nothing to ask: it levels up at once).
    sidekickLevelUp: (c, onDone) => {
      sk = { c, picks: {}, exp: c.expertise || {}, ans: { asi: [], skills: [], expertise: [] }, onDone, finish: () => { B.sidekickLevel(c, +c.level + 1, answers()); onDone(); } };
      const a = B.sidekickAsks(c.className, +c.level, +c.level + 1); a.choices.forEach(f => { sk.picks[f.name] = f.choices[0].name; });
      if (!a.choices.length && !a.asi && !a.expertise) return sk.finish();
      sidekickLevelRender(); $('dlg').showModal(); $('dlg').scrollTop = 0;
    },
  };
})();
