// =====================================================================
// SIDEKICKS (Tasha's Cauldron of Everything, ch. 4, pp. 142-147; ported to the 2024 rules)
// ---------------------------------------------------------------------
// A sidekick is a companion built from a creature's stat block (Challenge Rating 1/2 or lower) that takes levels in one
// of the sidekick classes the Tasha's pack brings (modules/private/tce/pack.js: Warrior, Expert, and Spellcaster as
// Mage, Healer or Prodigy). Nothing here runs while that pack is switched off (📦 Content): no class is marked sidekick.
//   Recruiting   the 🤝 Recruit a sidekick button on the Character tab (only there), outside a fight, while the party has a free place (a sidekick
//                takes one of the 4). Pick the class, the creature (Expert and Spellcaster need one that speaks a
//                language), the level (the party's average to start) and a name. The class's choices are asked as for
//                any character (saving throw, skills, Martial Role, Ability Score Improvements...).
//   The sheet    a normal character sheet: the stat block's ability scores, AC, Speed, senses, skill and save
//                proficiencies, Resistances and Immunities, its attacks as weapon rows (their stat-block bonus and damage,
//                which grow with the Proficiency Bonus and the ability's modifier, p. 142), Multiattack, its other actions
//                as buttons, and its traits, languages and gear in the notes. Hit Points: the stat block's at level 1,
//                then the Hit Die's average + CON per level; Hit Dice: the stat block's, one more per level.
//                "📄 Sidekick sheet" shows it all in one page (the layout of Andrew's Warrior sheet).
//   Playing      it is a party member like any other: 🤖 Auto (the default) or 🎮, on the map and in the Initiative order,
//                an equal share of XP, death saves at 0 Hit Points, the Level box on the sheet (Andrew's choice: the book
//                levels it with the party's average level).
// Not covered (the class features say so): armor, weapon and tool training (not checked for sidekicks), Defender,
// Coordinated Strike's extra 2d6, Inspiring Help, swapping a known spell at a level up (the spell picker allows any).
//   Sidekick.on(), Sidekick.classes(), Sidekick.creatures(cls), Sidekick.can(slug, cls), Sidekick.sheet(slug, o),
//   Sidekick.recruit(slug, o), Sidekick.pick(), Sidekick.is(id), Sidekick.view(), Sidekick.extras()
// State: the sidekick's own sheet keeps S.fx.sidekick = { slug, creature, cr, size, type, hp0, hd0, multi, src }.
// =====================================================================
(function () {
  if (typeof P === 'undefined' || !window.WildShape || !window.SRDEngine) return;
  const X = window.Sidekick = {};
  const n = v => parseInt(v) || 0;
  const crNum = s => { const m = /^(\d+)\/(\d+)$/.exec(String(s)); return m ? +m[1] / +m[2] : parseFloat(s) || 0; };
  const mon = slug => { try { return SRDEngine.lookupMonster(slug); } catch (e) { return null; } };
  const ABL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const SKILL_KEY = { 'sleight of hand': 'sleight', 'animal handling': 'animal' };

  X.classes = () => Object.keys(CLASSES).filter(c => CLASSES[c] && CLASSES[c].sidekick);
  X.on = () => X.classes().length > 0;
  const casts = cls => !!(CLASSES[cls] && CLASSES[cls].caster);
  const needsWords = cls => !/^Warrior/.test(cls);                 // Expert and Spellcaster: a language it can speak (p. 142, 144)
  // a language it can speak: not "None", not only understood ("understands Common but can't speak")
  const speaks = M => { const l = String((M && M.languages) || '').trim(); return !!l && !/^(none|—|-)$/i.test(l) && !/can.?t speak|cannot speak/i.test(l); };
  X.can = (slug, cls) => {
    const M = mon(slug); if (!M) return 'no such stat block';
    if (crNum(M.cr) > 0.5) return 'Challenge Rating above 1/2';
    if (cls && needsWords(cls) && !speaks(M)) return 'it speaks no language';
    return '';
  };
  let list = null;
  X.creatures = cls => {
    if (!list) { try { list = SRDEngine.findMonsters('').filter(m => crNum(m.cr) <= 0.5).map(m => mon(m.slug)).filter(Boolean).map(M => Object.assign({ slug: slugOf(M) }, M)); } catch (e) { list = []; } }
    return list.filter(M => !X.can(M.slug, cls)).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));
  };
  const slugOf = M => M.slug || String(M.name || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  X.is = id => { const m = id === undefined ? memberById(P.activeId) : memberById(id); const d = m ? (m.id === P.activeId ? S : m.data) : null; return !!(d && d.fx && d.fx.sidekick); };
  const mine = () => (S.fx && S.fx.sidekick) || null;

  // ---------- the sheet from the stat block ----------
  // o: { cls, level, name }
  X.sheet = (slug, o = {}) => {
    const M = mon(slug), f = WildShape.formOf(slug); if (!M || !f) return null;
    const ab = Object.assign({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, M.abilities || {}), md = k => scoreMod(n(ab[k]) || 10), pb0 = n(M.pb) || 2;
    // which ability an attack uses: its bonus less the creature's Proficiency Bonus; Strength or Dexterity first (p. 142:
    // a melee attack that could be either may use either), else the one that fits (a spell attack such as Radiant Flame)
    const abOf = a => { const want = n(a.toHit) - pb0, sd = a.kind === 'ranged' ? ['dex', 'str'] : ['str', 'dex'];
      return sd.concat(ABL.filter(k => !sd.includes(k))).find(k => md(k) === want) || (md('dex') > md('str') ? 'dex' : 'str'); };
    const weapons = f.attacks.map(a => { const w = WildShape.row(slug, a); if (!w) return null; const k = abOf(a); w.ability = k; w.beast.src = 'stat block'; w.beast.sk = { pb: pb0, ab: k, mod: md(k) }; return w; }).filter(Boolean);
    const effects = [], res = [].concat(M.resist || []), imm = [].concat(M.immune || []), ci = [].concat(M.condImmune || M.conditionImmune || []);
    if (res.length || imm.length || ci.length) effects.push({ name: `${M.name} (stat block)`, mods: Object.assign({ name: `${M.name} (stat block)` }, res.length ? { resist: res } : {}, imm.length ? { immuneDamage: imm } : {}, ci.length ? { immune: ci } : {}), perm: true });
    const skills = {}, expertise = {};
    Object.entries(M.skills || {}).forEach(([k, v]) => { const key = SKILL_KEY[k] || k; if (!SKILLS[key]) return; skills[key] = true; if (n(v) >= md(SKILLS[key]) + 2 * pb0) expertise[key] = true; });
    const saves = {}; Object.keys(M.saves || {}).forEach(k => { if (ABL.includes(k)) saves[k] = true; });
    const hd = /^(\d+)d(\d+)/.exec(String(M.hpDice || '')) || [null, '1', '8'];
    const L = Math.max(1, Math.min(20, n(o.level) || 1));
    const line = (xs, label) => (xs || []).length ? `${label}: ${xs.map(x => `${x.name}. ${x.text || ''}`.trim()).join(' ')}` : '';
    const notes = [`🤝 Sidekick (Tasha's Cauldron of Everything, p. 142): ${o.cls}, built on the ${M.name} stat block (${M.pack ? M.pack : 'SRD 5.2.1'}; ${M.size || 'Medium'} ${M.type || ''}, CR ${M.cr}${M.alignment ? ', ' + M.alignment : ''}).`,
      M.languages ? `Languages: ${M.languages}.` : '', M.gear ? `Gear: ${M.gear}.` : '',
      line(M.traits, 'Traits'), line((M.actions || []).filter(a => !/^multiattack$/i.test(a.name) && (a.toHit === undefined || a.toHit === null)), 'Other actions'),
      line(M.bonusActions, 'Bonus Actions'), line(M.reactions, 'Reactions'), line((M.actions || []).filter(a => /^multiattack$/i.test(a.name)), 'Multiattack (or Extra Attack, not both)')].filter(Boolean).join('\n');
    return {
      version: 3, name: o.name || M.name, alignment: M.alignment || '', level: String(L), appliedLevel: 0, className: o.cls, subClass: '', race: '', bg: '',
      hp: String(M.hp), maxHp: String(M.hp), tempHp: '0', ac: String(n(M.ac) || 10), armor: '', shield: false, speed: WildShape.speedText(f.speed), hitDice: `d${n(hd[2]) || 8}`, autoHP: true,
      senses: f.senses.join(', '), notes, stats: Object.fromEntries(ABL.map(k => [k, String(ab[k])])), saves, spellAbility: '',
      weapons, trackers: [], spells: [], inventory: [], skills, expertise, passiveBuffs: [], conditions: {}, exhaustion: 0, effects, feats: [], choices: {}, asi: {},
      deathSaves: { successes: 0, failures: 0 }, hitDiceUsed: 0, spellSlots: Array.from({ length: 10 }, () => ({ max: 0, used: 0 })),
      fx: { sidekick: { slug, creature: M.name, cr: String(M.cr), size: M.size || 'Medium', type: M.type || '', hp0: n(M.hp) || 1, hd0: n(hd[1]) || 1, multi: f.multi || 0, src: M.pack || 'SRD 5.2.1', saves0: Object.keys(saves) } }
    };
  };

  // ---------- joining the party ----------
  const avgLevel = () => { const ps = P.members.filter(m => !m.summon); return ps.length ? Math.max(1, Math.round(ps.reduce((t, m) => t + (n(memberData(m).level) || 1), 0) / ps.length)) : 1; };
  X.avgLevel = avgLevel;
  // Adds the sidekick, then asks its class's choices on its sheet. o: { cls, level, name, control }
  X.recruit = async (slug, o = {}) => {
    const cls = o.cls; if (!CLASSES[cls] || !CLASSES[cls].sidekick) { logMsg(`⚠️ ${cls || 'That'} isn't a sidekick class (is the Tasha's pack on?).`); return null; }
    const why = X.can(slug, cls); if (why) { logMsg(`⚠️ Can't make that sidekick: ${why}.`); return null; }
    if (partySize() >= MAX_PARTY) { logMsg(`⚠️ The party is full (${MAX_PARTY}): a sidekick takes a place.`); return null; }
    const d = X.sheet(slug, o); if (!d) return null;
    saveData();
    let k = 1; while (memberById(`pc-${k}`)) k++;
    const m = { id: `pc-${k}`, control: o.control || 'auto', data: d };
    P.members.push(m);
    switchMember(m.id);
    const ini = S.combat && S.combat.active && typeof joinFight === 'function' ? joinFight(m) : '';
    logMsg(`🤝 **${d.name}** joins the party as a level ${d.level} **${cls}** (a ${d.fx.sidekick.creature}, Tasha's sidekick rules). Its class choices come next; it is played by the computer (🤖 in the party bar: switch to 🎮 to play it yourself).${ini}`);
    if (typeof showTab === 'function') showTab('character');
    await syncFeatures();
    // the class's saving throw boxes were set by the sync; the stat block's own save proficiencies stay (p. 142)
    (d.fx.sidekick.saves0 || []).forEach(a => { const b = $(`save${a.toUpperCase()}`); if (b) b.checked = true; });
    if (typeof applyAutoHP === 'function') applyAutoHP(true);
    $('charHP').value = $('charMaxHP').value;
    if (typeof refreshSheet === 'function') refreshSheet();
    saveNow(); if (typeof renderRoster === 'function') renderRoster();
    if (casts(cls) && window.Builder && Builder.pickSpells) Builder.pickSpells({ reason: `${d.name} is a ${cls}: choose its cantrips and spells known.` });
    return m;
  };

  // ---------- choosing ----------
  X.pick = () => {
    const cs = X.classes(); if (!cs.length) return;
    const lv = avgLevel();
    const body = `<p class="tiny muted">Tasha's Cauldron of Everything, pp. 142-147. A creature of Challenge Rating 1/2 or lower takes levels in a sidekick class.
      It takes a place in the party, an equal share of XP, and levels up when you raise the Level box on its sheet.</p>
      <div class="inline-group"><label>Class <select id="skCls">${cs.map(c => `<option value="${esc(c)}">${window.Builder && Builder.icon && Builder.icon(c) ? Builder.icon(c) + ' ' : ''}${esc(c)}</option>`).join('')}</select></label>
      <label>Level <input id="skLvl" type="number" min="1" max="20" value="${lv}" style="width:60px"></label>
      <label>Name <input id="skName" placeholder="(the creature's)" style="width:140px"></label></div>
      <input id="skFind" placeholder="Search creatures…" style="width:100%;margin:6px 0">
      <div id="skList" style="max-height:45vh;overflow:auto"></div><button class="modal-skip" data-skip="1">Cancel</button>`;
    openModal('🤝 Recruit a sidekick', body);
    const draw = () => {
      const cls = $('skCls').value, q = String($('skFind').value || '').toLowerCase();
      const xs = X.creatures(cls).filter(M => !q || M.name.toLowerCase().includes(q) || String(M.type || '').toLowerCase().includes(q));
      $('skList').innerHTML = xs.map(M => `<button class="modal-choice-btn" data-slug="${esc(M.slug)}"><strong>${esc(M.name)}</strong><span>CR ${esc(M.cr)} · ${esc(M.size || '')} ${esc(M.type || '')} · AC ${n(M.ac)} · ${n(M.hp)} HP${M.languages ? ' · ' + esc(M.languages) : ''}</span></button>`).join('')
        || `<p class="muted">No creature fits${needsWords(cls) ? ' (an Expert or Spellcaster must speak a language)' : ''}.</p>`;
      document.querySelectorAll('#skList [data-slug]').forEach(b => { b.onclick = () => { const o = { cls: $('skCls').value, level: Math.max(1, Math.min(20, n($('skLvl').value) || 1)), name: String($('skName').value || '').trim() }; closeModal(); X.recruit(b.dataset.slug, o); }; });
    };
    $('skCls').onchange = draw; $('skFind').oninput = draw; draw();
    const sk = document.querySelector('#modalContent [data-skip]'); if (sk) sk.onclick = () => closeModal();
  };

  // ---------- one page in the layout of Andrew's Warrior sheet ----------
  X.view = () => {
    const s = mine(); if (!s) return;
    const p = window.FX && FX.profile ? FX.profile() : null, pb = profBonus();
    const row = (a, b) => `<tr><th style="text-align:left;padding-right:10px">${esc(a)}</th><td>${b}</td></tr>`;
    const sv = a => { const b = saveBonus(a); return fmtMod(b); };
    const saveOn = a => !!((p && p.saveProf && p.saveProf.includes(a)) || ($(`save${a.toUpperCase()}`) || {}).checked);
    const abil = ABL.map(a => `<tr><td>${a.toUpperCase()}</td><td>${abilScore(a)}</td><td>${fmtMod(abilMod(a))}</td><td>${sv(a)}</td><td>${saveOn(a) ? '●' : ''}</td></tr>`).join('');
    const skills = Object.keys(NAMES).map(k => { const t = skillTotal(k); return `<tr><td>${S.skills && S.skills[k] ? (S.expertise && S.expertise[k] ? '◆' : '●') : ''}</td><td>${esc(NAMES[k])} (${SKILLS[k].toUpperCase()})</td><td>${fmtMod(t.total)}</td></tr>`; }).join('');
    const atk = (S.weapons || []).filter(w => !w.placeholder).map(w => { let a = null; try { a = window.FX && FX.attackPreview ? FX.attackPreview(w) : null; } catch (e) { a = null; }
      return `<tr><td>${esc(w.name)}</td><td>${a ? fmtMod(a.toHit) : ''}</td><td>${esc(a ? a.dmg : `${w.dmgDice || ''} ${w.dmgType || ''}`)}${w.beast && w.beast.extra && w.beast.extra.length ? ' + ' + w.beast.extra.map(x => `${x.dice} ${x.type}`).join(' + ') : ''}${a && a.critRange < 20 ? ` (crit ${a.critRange}-20)` : ''}</td></tr>`; }).join('');
    const per = window.FX && FX.attacksPerAction ? FX.attacksPerAction() : 1;
    const notes = String($('charNotes').value || '').split('\n');
    const html = `<div class="tiny" style="max-height:70vh;overflow:auto">
      <h3>Identity</h3><table>${row('Sidekick name', esc($('charName').value || ''))}${row('Base creature', esc(s.creature))}${row('Controlled by', esc(((memberById(P.activeId) || {}).control === 'auto') ? '🤖 Auto (computer)' : '🎮 Player'))}
        ${row('Stat block source', esc(s.src))}${row('Alignment', esc($('charAlignment').value || '—'))}${row('Class and level', `${esc($('charClass').value)} ${charLevel()}`)}</table>
      <h3>Ability scores and saves</h3><table><tr><th>Ability</th><th>Score</th><th>Mod</th><th>Save</th><th>P</th></tr>${abil}</table>
      <h3>Skills</h3><table>${skills}</table>
      <h3>Combat summary</h3><table>${row('AC', esc(String(p && p.ac !== undefined ? p.ac : $('charAC').value)))}${row('Initiative', fmtMod(initiativeBonus()))}${row('Proficiency Bonus', fmtMod(pb))}
        ${row('Speed', esc($('charSpeed').value))}${row('Hit Points', `${esc($('charHP').value)} / ${esc($('charMaxHP').value)}${n($('charTempHP').value) ? ` (+${n($('charTempHP').value)} temporary)` : ''}`)}
        ${row('Attacks per Attack action', String(per))}${row('Hit Die', esc($('charHitDice').value))}${row('Total Hit Dice', String(hitDiceTotal()))}${row('Passive Perception', String(10 + skillTotal('perception').total))}
        ${row('Death saves', `${(S.deathSaves || {}).successes || 0} successes, ${(S.deathSaves || {}).failures || 0} failures`)}</table>
      <h3>Attacks and actions</h3><table><tr><th>Name</th><th>To hit</th><th>Damage</th></tr>${atk}</table>
      <h3>Monster stat block details</h3><table>${row('Size / type', esc(`${s.size} ${s.type}, CR ${s.cr}`))}${row('Senses', esc($('charSenses') ? $('charSenses').value : ''))}
        ${row('Resistances / immunities', esc([p && p.resist && p.resist.length ? 'Resist ' + p.resist.join(', ') : '', p && p.immune && p.immune.length ? 'Immune ' + p.immune.join(', ') : '', p && p.condImmune && p.condImmune.length ? 'Condition immune ' + p.condImmune.join(', ') : ''].filter(Boolean).join('; ') || '—'))}</table>
      <h3>Traits, features and gear</h3>${notes.map(l => `<p>${esc(l)}</p>`).join('')}
      <p>${(S.trackers || []).map(t => `<strong>${esc(t.name)}</strong>`).join(' · ')}</p></div>
      <button class="modal-skip" onclick="window.print()">🖨️ Print</button> <button class="modal-skip" onclick="closeModal()">Close</button>`;
    openModal(`📄 ${esc($('charName').value || 'Sidekick')}: sidekick sheet`, html);
  };

  // ---------- buttons ----------
  X.extras = () => {
    const out = []; if (!X.on()) return out;
    const s = mine();
    if (s) {
      out.push({ id: 'fx:Sidekick sheet', name: '📄 Sidekick sheet', cost: 'free', own: true, text: `${s.creature} (Tasha's sidekick): the whole sheet on one page.`, run: () => { X.view(); return true; } });
      // the stat block's actions that aren't attacks, and its Bonus Actions: buttons that note what they do
      const f = WildShape.formOf(s.slug);
      (f ? f.specials : []).forEach(x => out.push({ id: `fx:Sidekick ${x.name}`, name: x.name, cost: x.cost, own: true, icon: '🤝', text: x.text,
        run: WildShape.special(f, x, () => logMsg(`🤝 **${$('charName').value || s.creature}** ${verbFor($('charName').value || s.creature, 'uses')} **${x.name}**: ${x.text}`)) }));
    }
    return out;
  };

  // Why a sidekick can't be recruited now ('' when it can): a free party place, and not in a fight
  X.why = () => !X.on() ? "the Tasha's pack is off" : (S.combat && S.combat.active) ? 'not during a fight' : partySize() >= MAX_PARTY ? `the party is full (${MAX_PARTY})` : '';
  // The 🤝 Recruit a sidekick button on the Character tab, beside 👥 Characters (js/party.js); only with the pack on
  document.addEventListener('DOMContentLoaded', () => {
    const host = document.querySelector('#tab-character .char-tools');
    if (!host || !X.on() || $('btnSidekick')) return;
    const b = document.createElement('button');
    b.id = 'btnSidekick'; b.className = 'mini-btn'; b.textContent = '🤝 Recruit a sidekick';
    b.title = "Tasha's sidekick: a creature of CR 1/2 or lower joins this party with a sidekick class (it takes a party place)";
    b.onclick = () => {
      const why = X.why();
      if (!why) return X.pick();
      openModal('🤝 Recruit a sidekick', `<p>Can't recruit a sidekick now: ${esc(why)}.</p><button class="modal-skip" data-skip="1">OK</button>`);
      const ok = document.querySelector('#modalContent [data-skip]'); if (ok) ok.onclick = () => closeModal();
    };
    const at = $('btnCharacters') || host.querySelector('.bld-open');
    if (at) at.insertAdjacentElement('afterend', b); else host.appendChild(b);
  });

  // the party bar chip
  if (WildShape.chipHTML) {
    const chip0 = WildShape.chipHTML;
    WildShape.chipHTML = id => {
      const base = chip0(id), m = id === undefined || id === null ? memberById(P.activeId) : memberById(id);
      const d = m ? (m.id === P.activeId ? S : m.data) : null, s = d && d.fx && d.fx.sidekick;
      return s ? base + `<span class="chip chip-good" title="${esc(`Tasha's sidekick: ${s.creature} (CR ${s.cr}).`)}">🤝 ${esc(s.creature)} sidekick</span>` : base;
    };
  }
})();
