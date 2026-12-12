// =====================================================================
// SHAPE-CHANGING SPELLS (base-rules gap list, batch 5; SRD 5.2.1). Rules in SpellFX.RULES (js/spellfx.js); a companion's form
// is a WildShape form (js/wildshape.js) marked with the spell, a foe's form swaps its stat block.
//   Polymorph        a foe (WIS save) or a companion (willing): a Beast of Challenge Rating up to the target's (its level for a
//                    hero). Game statistics are the Beast's (a hero keeps nothing but Hit Points: STR to CHA are the Beast's),
//                    Temporary Hit Points equal to the Beast's Hit Points; the spell ends on the target when they are gone,
//                    and they vanish when it ends. No spells, no gear.
//   True Polymorph   the same with any creature of Challenge Rating up to the target's; held for the full hour, it stays.
//   Shapechange      yourself: any creature (not a Construct or Undead) of Challenge Rating up to your level. You keep INT, WIS,
//                    CHA and your spellcasting; Temporary Hit Points of the first form; a Magic action changes the form.
//   Animal Shapes    willing companions: a Large or smaller Beast of Challenge Rating 4 or lower each; INT, WIS and CHA stay;
//                    no spells; a Bonus Action ends it. Not Concentration (it ends with a Long Rest here, not after 24 hours).
// A foe's form: e.poly = { spell, by, form, temp, baseAc, was: {...}, name }. A hero's: S.fx.wild with .spell and .by.
// Not covered: turning a creature into an object or an object into a creature (True Polymorph); the spells' range; the
//   anatomy limits on actions beyond "no spells"; a polymorphed hero's saving throw proficiencies (it keeps its own); a cast
//   at a foe outside a fight doesn't start one (the spell asks its target after the cast, js/initiative.js).
// =====================================================================
(function () {
  const X = window.SpellFX, W = window.WildShape; if (!X || !X.RULES || !W) return;
  const SP = () => window.Spells, R = X.RULES;
  const crNum = s => { const m = /^(\d+)\/(\d+)$/.exec(String(s)); return m ? +m[1] / +m[2] : parseFloat(s) || 0; };
  const crText = n => (n === 0.125 ? '1/8' : n === 0.25 ? '1/4' : n === 0.5 ? '1/2' : String(n));
  const nameOf = id => { const m = memberById(id); return m ? memberName(m) : '?'; };
  const foeOf = id => S.enemies.find(e => String(e.id) === String(id) && e.hp > 0) || null;
  const mon = slug => { try { return SRDEngine.lookupMonster(slug); } catch (x) { return null; } };
  const SPELLS = ['Polymorph', 'True Polymorph', 'Shapechange', 'Animal Shapes'];
  const FULL = ['Polymorph', 'True Polymorph'];                 // all six scores are the form's; the spell ends with its Temporary HP
  const wildOf = m => (m ? (m.id === P.activeId ? S.fx && S.fx.wild : m.data && m.data.fx && m.data.fx.wild) : null) || null;
  const st = () => (S.fx && S.fx.wild) || null;
  const lvlOf = id => (id === P.activeId ? charLevel() : parseInt(((memberById(id) || {}).data || {}).level) || 1);
  const redraw = () => { if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderRoster === 'function') renderRoster(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); };
  const stillOn = (spell, me) => P.activeId === me && S.concentration && S.concentration.spell === spell;

  // ---------- the forms ----------
  function forms(maxCR, test) {
    let list = []; try { list = SRDEngine.findMonsters('', { maxCR }); } catch (x) { list = []; }
    return list.filter(m => test(m));
  }
  const beast = m => /^beast/i.test(String(m.type || ''));
  const SIZES = ['tiny', 'small', 'medium', 'large'];
  // a list with a filter box; resolves with a slug (the first one when the window is closed another way), or null when empty
  function pickForm(title, note, list) {
    return new Promise(resolve => {
      if (!list.length) { resolve(null); return; }
      let done = false; const pick = slug => { if (done) return; done = true; if ($('modalOverlay').style.display === 'flex') closeModal(); resolve(slug); };
      const btn = (m, i) => `<button class="modal-choice-btn" data-i="${i}"><strong>${esc(m.name)}</strong> <span class="muted">CR ${esc(m.cr)} · ${esc(m.size || '')} ${esc(m.type || '')} · AC ${esc(m.ac)} · ${esc(m.hp)} HP</span></button>`;
      openModal(title, `<p class="muted" style="margin-bottom:8px;">${esc(note)}</p><input type="text" id="polyFilter" placeholder="Filter by name or type" style="width:100%;margin-bottom:8px"><div id="polyList" style="max-height:50vh;overflow:auto"></div>`);
      const draw = () => {
        const q = String(($('polyFilter') || {}).value || '').toLowerCase();
        const shown = list.map((m, i) => [m, i]).filter(([m]) => !q || m.name.toLowerCase().includes(q) || String(m.type || '').toLowerCase().includes(q));
        $('polyList').innerHTML = shown.map(([m, i]) => btn(m, i)).join('') || '<p class="muted">No match.</p>';
        document.querySelectorAll('#polyList button.modal-choice-btn').forEach(b => { b.onclick = () => pick(list[+b.dataset.i].slug); });
      };
      $('polyFilter').oninput = draw; draw();
      const t = setInterval(() => { if (done) return clearInterval(t); if ($('modalOverlay').style.display !== 'flex') { clearInterval(t); pick(list[0].slug); } }, 200);
    });
  }
  function ask(title, note, opts) {        // [{label, value}] → value (the first when the window is closed another way)
    return new Promise(resolve => {
      if (opts.length === 1) { resolve(opts[0].value); return; }
      let done = false; const pick = v => { if (done) return; done = true; if ($('modalOverlay').style.display === 'flex') closeModal(); resolve(v); };
      openModal(title, `<p class="muted" style="margin-bottom:10px;">${esc(note)}</p>` + opts.map((o, k) => `<button class="modal-choice-btn" data-k="${k}"><strong>${esc(o.label)}</strong>${o.sub ? `<br><span class="muted">${esc(o.sub)}</span>` : ''}</button>`).join(''));
      document.querySelectorAll('#modalContent button.modal-choice-btn').forEach(b => { b.onclick = () => pick(opts[+b.dataset.k].value); });
      const t = setInterval(() => { if (done) return clearInterval(t); if ($('modalOverlay').style.display !== 'flex') { clearInterval(t); pick(opts[0].value); } }, 200);
    });
  }

  // ---------- a companion (or yourself) ----------
  let entering = false;
  function setTemp(n) {
    const el = $('charTempHP'), cur = parseInt(el.value) || 0;
    if (n === 0 ? cur > 0 : n > cur) { el.value = n; if (typeof hpChanged === 'function') hpChanged(true); }
  }
  // the member on screen becomes slug; temp: give the form's Hit Points as Temporary Hit Points
  function shapeHere(slug, spell, by, temp) {
    entering = true;
    try {
      // Shapechange keeps spellcasting: Wild Shape's "No spells in this form." doesn't apply
      const lm = window.logMsg; if (spell === 'Shapechange') window.logMsg = (t, ...r) => lm(String(t).replace(' No spells in this form.', ''), ...r);
      let ok; try { ok = W.enter(slug); } finally { window.logMsg = lm; }
      if (!ok) return false;
      Object.assign(S.fx.wild, { spell, by });
      if (temp) { const m = mon(slug); setTemp(parseInt(m && m.hp) || 0); }
    } finally { entering = false; }
    saveData(); return true;
  }
  // run fn with member id on screen, then come back
  function as(id, fn) { return memberById(id) ? asMember(id, fn) : undefined; }
  const shapeMember = (id, slug, spell, by) => as(id, () => shapeHere(slug, spell, by, true));
  // the form of the member on screen ends: the Temporary Hit Points it gave vanish
  function unshapeHere(why) { if (!st() || !st().spell) return false; return W.leave(why); }

  // ---------- a foe ----------
  const holdsAc = e => ((e && e.spellHolds) || []).reduce((t, h) => t + (parseInt(h.ac) || 0), 0);      // Slow's −2 (js/spellrules.js)
  const KEYS = ['monster', 'attacks', 'actions', 'speed', 'uses'];
  function shapeFoe(e, slug, spell, by) {
    const m = SRDEngine.monsterToEnemy(slug, { id: e.id, name: e.name }); if (!m) return false;
    if (e.poly) revertFoe(e);
    const was = {}; KEYS.forEach(k => { was[k] = e[k]; });
    e.poly = { spell, by, slug, form: (mon(slug) || {}).name || slug, temp: parseInt(m.hp) || 0, baseAc: (parseInt(e.ac) || 10) + holdsAc(e), was, name: e.name };
    e.monster = m.monster; e.attacks = m.attacks; e.actions = undefined; e.speed = m.speed; delete e.uses;
    e.ac = (parseInt(m.ac) || 10) - holdsAc(e);
    e.name = `${e.poly.name} (${e.poly.form})`;
    SP().addEffect(e.id, { name: spell, mods: {}, source: by, rounds: null, poly: true });
    return true;
  }
  function revertFoe(e, why) {
    const p = e.poly; if (!p) return '';
    KEYS.forEach(k => { if (p.was[k] === undefined) delete e[k]; else e[k] = p.was[k]; });
    e.ac = p.baseAc - holdsAc(e); e.name = p.name;
    if (e.effects) e.effects = e.effects.filter(x => !(x.poly && x.name === p.spell));
    delete e.poly;
    return `🔄 ${e.name} returns to its own shape (${p.spell}${why ? `: ${why}` : ''}).`;
  }

  // ---------- the spells ----------
  function targetsFor(c) {
    const foes = S.enemies.filter(e => e.hp > 0 && !((e.spellHolds || []).some(h => h.banished)));
    const cur = foes.find(e => String(e.id) === String(S.targetId));
    const fo = (cur ? [cur] : []).concat(foes.filter(e => e !== cur)).map(e => ({ label: e.name, sub: `foe, CR ${e.cr != null ? e.cr : '?'}: a Wisdom save`, value: 'f:' + e.id }));
    const al = P.members.filter(m => !memberDead(m)).map(m => ({ label: memberName(m), sub: `companion, level ${lvlOf(m.id)}: willing, no save`, value: 'm:' + m.id }));
    return fo.concat(al);
  }
  function polyRule(spell, test, kind) {
    return { who: 'self', run(c) {
      const me = P.activeId, dc = spellDC(), opts = targetsFor(c);
      c.lines.push(`*(${spell}: the target and its new form are asked.)*`);
      ask(`✨ ${spell}: on whom?`, 'A foe makes a Wisdom saving throw; a companion is willing.', opts).then(v => {
        if (!stillOn(spell, me)) return;
        if (v.startsWith('f:')) {
          const e = foeOf(v.slice(2)); if (!e) return;
          const sv = SP().enemySave(e, 'wis', dc, 'effect'); logMsg(sv.line);
          if (sv.ok) { logMsg(`${e.name} resists **${spell}**.`); saveData(); return; }
          const cr = crNum(e.cr);
          const list = forms(cr, test).sort((a, b) => crNum(a.cr) - crNum(b.cr) || a.name.localeCompare(b.name));
          return pickForm(`✨ ${spell}: ${e.name} becomes...`, `${kind} of Challenge Rating ${crText(cr)} or lower.`, list).then(slug => {
            if (!slug || !stillOn(spell, me) || !(e.hp > 0)) { if (!slug) logMsg(`⚠️ No form of Challenge Rating ${crText(cr)} or lower in the monster data: ${e.name} keeps its shape.`); return; }
            if (shapeFoe(e, slug, spell, me)) logMsg(`🐸 **${e.poly.name}** takes the form of a **${e.poly.form}** (${spell}): AC ${e.ac}, its attacks are the form's, ${e.poly.temp} Temporary Hit Points. It returns to its shape when they are gone or the spell ends.`);
            saveData(); redraw();
          });
        }
        const id = v.slice(2), lv = lvlOf(id);
        const list = forms(lv, test).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));
        return pickForm(`✨ ${spell}: ${nameOf(id)} becomes...`, `${kind} of Challenge Rating ${lv} or lower.`, list).then(slug => {
          if (!slug || !stillOn(spell, me)) return;
          if (shapeMember(id, slug, spell, me)) logMsg(`✨ ${nameOf(id)} has ${parseInt((mon(slug) || {}).hp) || 0} Temporary Hit Points from **${spell}**; the form ends when they are gone. No spells in this form.`);
          redraw();
        });
      });
    } };
  }
  R['polymorph'] = polyRule('Polymorph', beast, 'A Beast');
  R['true-polymorph'] = polyRule('True Polymorph', () => true, 'Any creature');
  const scOK = m => !/^(construct|undead)/i.test(String(m.type || ''));
  function shapechangePick(lv) {
    const list = forms(lv, scOK).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));
    return pickForm('✨ Shapechange: which form?', `A creature of Challenge Rating ${lv} or lower, not a Construct or Undead, that you have seen.`, list);
  }
  R['shapechange'] = { who: 'self', run(c) {
    const me = P.activeId;
    c.lines.push('*(The form is asked.)*');
    shapechangePick(charLevel()).then(slug => {
      if (!slug || !stillOn('Shapechange', me)) return;
      if (shapeHere(slug, 'Shapechange', me, true)) logMsg(`✨ ${nameOf(me)} keeps Intelligence, Wisdom, Charisma and spellcasting, and has ${parseInt((mon(slug) || {}).hp) || 0} Temporary Hit Points (Shapechange). A Magic action changes the form.`);
      redraw();
    });
  } };
  R['animal-shapes'] = { who: 'allies', targets: 6, run(c) {
    const me = P.activeId, ids = c.targets.length ? c.targets.slice() : [me];
    const list = forms(4, m => beast(m) && SIZES.includes(String(m.size || '').toLowerCase())).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));
    c.lines.push(`*(A form for each of ${ids.map(nameOf).join(', ')} is asked.)*`);
    const next = () => {
      const id = ids.shift(); if (id === undefined || P.activeId !== me) { redraw(); return; }
      pickForm(`✨ Animal Shapes: ${nameOf(id)} becomes...`, 'A Large or smaller Beast of Challenge Rating 4 or lower.', list).then(slug => {
        if (slug && P.activeId === me && shapeMember(id, slug, 'Animal Shapes', me)) logMsg(`✨ ${nameOf(id)} has ${parseInt((mon(slug) || {}).hp) || 0} Temporary Hit Points (Animal Shapes). A Bonus Action ends the form.`);
        next();
      });
    };
    next();
  } };

  // ---------- the hooks ----------
  // the scores: Polymorph and True Polymorph replace INT, WIS and CHA too
  const mental = k => { const w = st(); if (!w || !FULL.includes(w.spell) || !['int', 'wis', 'cha'].includes(k)) return null; const m = mon(w.slug); return m && m.abilities && m.abilities[k] != null ? parseInt(m.abilities[k]) : null; };
  const score0 = W.score; W.score = (k, own) => { const v = mental(k); return v != null ? v : score0(k, own); };
  const ov0 = W.overlay; W.overlay = x => {
    const out = ov0(x), w = x && x.fx && x.fx.wild;
    if (w && FULL.includes(w.spell)) { const m = mon(w.slug); if (m && m.abilities) { out.stats = Object.assign({}, out.stats); ['int', 'wis', 'cha'].forEach(k => { if (m.abilities[k] != null) out.stats[k] = parseInt(m.abilities[k]); }); } }
    return out;
  };
  // Shapechange keeps spellcasting; the others cast nothing
  const bl0 = W.blocked; W.blocked = s => { const w = st(); if (w && w.spell === 'Shapechange') return ''; if (w && w.spell) return `can't cast spells while transformed (${w.spell})`; return bl0(s); };
  // a form from a spell replaces the game statistics (SRD Shapechange keeps only Spellcasting): no Wild Shape on top of it
  const use0 = W.use; W.use = function (opts, go) { const w = st(); if (w && w.spell) { logMsg(`🚫 ${$('charName').value || 'You'} can't use Wild Shape while transformed by ${w.spell}: the form's stat block replaces the class features.`); return false; } return use0.apply(this, arguments); };
  // only Animal Shapes ends with a Bonus Action; Shapechange changes the form with a Magic action
  const ex0 = W.extras; W.extras = () => {
    const out = ex0(), w = st(); if (!w || !w.spell) return out;
    const keep = w.spell === 'Animal Shapes' ? out : out.filter(x => x.id !== 'fx:Leave Beast form');
    if (w.spell === 'Shapechange') keep.unshift({ id: 'fx:Shapechange form', name: 'Change form', cost: 'action', own: true, icon: '🐾', text: 'Shapechange: a Magic action to take another eligible form (no new Temporary Hit Points).',
      run: () => { const me = P.activeId; shapechangePick(charLevel()).then(slug => { if (!slug || P.activeId !== me || !st() || st().spell !== 'Shapechange') return; shapeHere(slug, 'Shapechange', w.by, false); redraw(); }); return true; } });
    return keep;
  };
  const chip0 = W.chipHTML; W.chipHTML = id => {
    const html = chip0(id); if (!html) return html;
    const w = wildOf(memberById(id == null ? P.activeId : id)); return w && w.spell ? html.replace('(Wild Shape)', `(${w.spell})`).replace(' form</span>', ` (${esc(w.spell)})</span>`) : html;
  };
  // the Temporary Hit Points of a spell form vanish with it
  const leave0 = W.leave; W.leave = why => { const w = st(), r = leave0(why); if (r && w && w.spell) setTemp(0); return r; };
  // a spell form doesn't end on Incapacitated (Wild Shape's rule); Polymorph and True Polymorph end when their Temporary HP are gone
  const sweep0 = W.sweep; let busy = false;
  W.sweep = () => {
    if (entering || busy) return;
    const w = st(); if (!w || !w.spell) return sweep0();
    if (!FULL.includes(w.spell) || (parseInt($('charTempHP').value) || 0) > 0) return;
    busy = true;
    try {
      const by = w.by, spell = w.spell; unshapeHere('no Temporary Hit Points left');
      if (by != null) setTimeout(() => dropConc(by, spell), 0);
    } finally { busy = false; }
  };
  // the caster's Concentration ends when nothing is left under the spell
  function dropConc(by, spell) {
    const m = memberById(by); if (!m) return;
    const c = by === P.activeId ? S.concentration : (m.data || {}).concentration;
    if (!c || c.spell !== spell) return;
    const any = S.enemies.some(e => e.poly && e.poly.spell === spell && String(e.poly.by) === String(by)) || P.members.some(x => { const w = wildOf(x); return w && w.spell === spell && String(w.by) === String(by); });
    if (!any) as(by, () => SP().endConcentration(`no creature is under ${spell} any more`));
    redraw();
  }
  // a foe's Temporary Hit Points take damage first; the form ends when they are gone
  const ON = (n, fn) => { const o = window[n]; if (typeof o === 'function') window[n] = function (...a) { return fn(o, a, this); }; };
  ON('damageEnemy', (o, a, self) => {
    const e = a[0], amt = a[1];
    if (!e || !e.poly || !(amt > 0) || !(e.poly.temp > 0)) return o.apply(self, a);
    const take = Math.min(e.poly.temp, amt); e.poly.temp -= take;
    const p = e.poly, note = `${e.name}'s Temporary Hit Points (${p.spell}) take ${take}${p.temp > 0 ? `, ${p.temp} left` : ''}.`;
    const out = o.call(self, e, amt - take, ...a.slice(2));
    if (p.temp > 0) return `${note} ${out}`;
    const back = revertFoe(e, 'no Temporary Hit Points left');
    if (p.by != null) setTimeout(() => dropConc(p.by, p.spell), 0);
    renderEnemies(); renderPlay();
    return `${note} ${back} ${e.hp > 0 ? `${e.name}: ${e.hp}/${e.maxHp} HP` : out}`;
  });
  // Concentration ends: the forms end (True Polymorph held the full hour stays)
  const ce0 = X.concEnded;
  X.concEnded = (spell, conc) => {
    const r = ce0(spell, conc);
    try {
      if (!SPELLS.includes(spell)) return r;
      const by = P.activeId, keep = spell === 'True Polymorph' && conc && conc.rounds != null && conc.rounds <= 0;
      S.enemies.forEach(e => {
        if (!e.poly || e.poly.spell !== spell || String(e.poly.by) !== String(by)) return;
        if (keep) { e.poly.by = null; logMsg(`🔄 ${e.name} stays in its new shape: True Polymorph was held the full hour.`); } else logMsg(revertFoe(e, 'the spell ends'));
      });
      P.members.filter(m => { const w = wildOf(m); return w && w.spell === spell && String(w.by) === String(by); }).forEach(m => {
        if (keep) { wildOf(m).by = null; logMsg(`🔄 ${nameOf(m.id)} stays in the new shape: True Polymorph was held the full hour.`); } else as(m.id, () => unshapeHere('the spell ends'));
      });
      redraw();
    } catch (x) { console.warn(x); }
    return r;
  };
  window.Polymorph = { shapeFoe, revertFoe, shapeMember, forms };
})();
