// =====================================================================
// WILD SHAPE: THE BEAST FORM (gap analysis must-have 13, PHB Druid).
// Using Wild Shape opens a list of Beast forms the druid's level allows (Challenge Rating 1/4 or lower with no Fly
// Speed; 1/2 at level 4; 1 and a Fly Speed at level 8). Picking one spends the use and the Bonus Action, gives the
// Temporary Hit Points (js/features-ui.js) and puts the druid in that form:
//   - Armor Class, Speed (walk, fly, climb, swim, burrow) and senses are the Beast's
//   - Strength, Dexterity and Constitution are the Beast's (checks, saves, initiative); Hit Points, Hit Dice,
//     Intelligence, Wisdom, Charisma, class features and proficiencies stay the druid's
//   - the weapon list becomes the Beast's attacks, with the attack bonus and damage of its stat block. Extra damage of
//     another type (venom) is rolled with the hit; what else a hit does is noted in the log. Multiattack gives that
//     many attacks with the Attack action. Its other actions and Bonus Actions are buttons that note what they do.
//   - no spells (Beast Spells at level 18 lifts that); Concentration on a spell cast earlier goes on
// The form ends with "Leave Beast form" (a Bonus Action), when the druid uses Wild Shape again, is Incapacitated or
// drops to 0 Hit Points, or finishes a Long Rest. The druid's own weapons and Speed come back.
//   WildShape.form() / formFor(data)   the form of the character on screen / of any saved character, or null
//   WildShape.forms(level)             the forms that level allows
//   WildShape.use(opts, go)            the Wild Shape button: pick, then go() spends it (js/features-ui.js)
//   WildShape.enter(slug) / leave(why)
//   WildShape.score(k, own)            STR, DEX and CON in the form (js/utils.js abilMod)
//   WildShape.overlay(data)            the same for the rules profile (js/features-ui.js shape)
//   WildShape.weapon(wp, w, p)         a Beast attack's bonus and damage (js/features-ui.js wProf)
//   WildShape.onHit(w, crit, parts, lines, foe, adv), rePick(wp, w, {target, adv}), multi(), extras(), blocked(), chipHTML(id)
// Not enforced: the number of forms a druid knows (4, 6 or 8): every Beast the level allows is offered.
// Traits such as Pack Tactics are shown on the form's chip as a reminder; they are not applied automatically.
// State: S.fx.wild = { slug, name, own: { weapons, speed } } (saved with the character).
// =====================================================================
(function () {
  const W = window.WildShape = {};
  // Stat blocks that aren't monsters (a spell's Otherworldly Steed): functions slug -> monster object, or null.
  // A summoned creature (js/summons.js) is a party member kept in its form for good: S.fx.wild.summon is set.
  W.resolvers = [];
  const crNum = s => { const m = /^(\d+)\/(\d+)$/.exec(String(s)); return m ? +m[1] / +m[2] : parseFloat(s) || 0; };
  const who = () => $('charName').value || 'You';
  const capW = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const cache = {};
  function formOf(slug) {
    if (!slug) return null;
    if (slug in cache) return cache[slug];
    let m = null;
    for (const f of W.resolvers) { try { m = f(slug); } catch (e) { m = null; } if (m) break; }      // a summoned creature's own stat block (js/summons.js)
    if (!m) { try { m = SRDEngine.lookupMonster(slug); } catch (e) { m = null; } }
    if (!m) return (cache[slug] = null);
    const so = foeSpeedObj(m.speed), sp = so && typeof so === 'object' ? so : { walk: 30 };   // text ("0 ft") is read as a stat block's speeds (js/combat.js)
    const n = v => parseInt(v) || 0;
    const speed = { walk: sp.walk === undefined ? 0 : n(sp.walk), fly: n(sp.fly), climb: n(sp.climb), swim: n(sp.swim), burrow: n(sp.burrow), hover: !!sp.hover || /hover/i.test(String(sp.fly || '')) };
    const acts = m.actions || [];
    const multiA = acts.find(a => /^multiattack$/i.test(a.name));
    let multi = 0;
    if (multiA) { const first = String(multiA.text || '').split('.')[0]; (first.match(/\b(one|two|three|four|five)\b/gi) || []).forEach(x => { multi += NUM[x.toLowerCase()]; }); }
    const special = (a, cost) => ({ name: a.name, cost, text: a.text || '' });
    return (cache[slug] = {
      slug, name: m.name, cr: m.cr, size: m.size || 'Medium', ac: n(m.ac) || 10, speed,
      abilities: { str: n((m.abilities || {}).str) || 10, dex: n((m.abilities || {}).dex) || 10, con: n((m.abilities || {}).con) || 10 },
      senses: String(m.senses || '').split(/[;,]/).map(s => s.trim().replace(/\.$/, '')).filter(s => s && !/passive/i.test(s)),
      attacks: acts.filter(a => a.toHit !== undefined && a.toHit !== null),
      specials: acts.filter(a => (a.toHit === undefined || a.toHit === null) && !/^multiattack$/i.test(a.name)).map(a => special(a, 'action')).concat((m.bonusActions || []).map(a => special(a, 'bonus'))),
      traits: (m.traits || []).map(t => ({ name: t.name, text: t.text || '' })), multi, block: m
    });
  }
  const st = () => (S.fx && S.fx.wild) || null;
  W.formOf = formOf;
  const summoned = () => !!(st() && st().summon);
  W.form = () => { const w = st(); return w ? formOf(w.slug) : null; };
  W.formFor = d => (d && d.fx && d.fx.wild ? formOf(d.fx.wild.slug) : null);
  W.active = () => !!W.form();
  const speedText = sp => `${sp.walk}ft` + ['fly', 'climb', 'swim', 'burrow'].filter(k => sp[k] > 0).map(k => `, ${k} ${sp[k]}`).join('') + (sp.hover && sp.fly ? ' (hover)' : '');
  W.speedText = speedText;

  // ---------- which forms ----------
  W.limits = lvl => (lvl >= 8 ? { cr: 1, fly: true, known: 8 } : lvl >= 4 ? { cr: 0.5, fly: false, known: 6 } : { cr: 0.25, fly: false, known: 4 });
  let beasts = null;
  W.forms = lvl => {
    if (!beasts) { try { beasts = SRDEngine.findMonsters('').filter(m => m.type === 'Beast' && crNum(m.cr) <= 1).map(m => formOf(m.slug)).filter(Boolean); } catch (e) { beasts = []; } }
    const lim = W.limits(lvl === undefined ? charLevel() : lvl);
    return beasts.filter(f => crNum(f.cr) <= lim.cr && (lim.fly || !f.speed.fly)).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));
  };
  const atkText = a => `${a.name} ${fmtMod(a.toHit)}, ${(a.damage || []).map(d => `${d.dice} ${d.type}`).join(' + ') || 'no damage'}${a.kind === 'ranged' && Array.isArray(a.range) ? ` (range ${a.range[0]}/${a.range[1]} ft)` : ''}`;
  const summary = f => `CR ${f.cr} · AC ${f.ac} · ${speedText(f.speed)}${f.senses.length ? ' · ' + f.senses.join(', ') : ''}<br>${f.attacks.map(atkText).join('; ') || 'no attack'}${f.multi ? ` · ${f.multi} attacks an action` : ''}${f.specials.length ? ' · ' + f.specials.map(x => x.name).join(', ') : ''}${f.traits.length ? ' · ' + f.traits.map(x => x.name).join(', ') : ''}`;
  W.pick = () => new Promise(resolve => {
    const list = W.forms(), lim = W.limits(charLevel());
    if (!list.length) { logMsg('⚠️ No Beast form found in the monster data.'); resolve(null); return; }
    openModal('Wild Shape: which Beast?', `<p class="muted">Level ${charLevel()}: Challenge Rating ${lim.cr === 0.25 ? '1/4' : lim.cr === 0.5 ? '1/2' : '1'} or lower${lim.fly ? '' : ', no Fly Speed'}. A druid knows ${lim.known} forms; pick one of yours.</p>`
      + `<div style="max-height:55vh;overflow:auto">` + list.map((f, i) => `<button class="modal-choice-btn" data-i="${i}"><strong>${esc(f.name)}</strong><span>${summary(f)}</span></button>`).join('') + '</div><button class="modal-skip" data-i="-1">Cancel</button>', () => resolve(null));
    document.querySelectorAll('#modalContent button').forEach(b => { b.onclick = () => { closeModal(); const f = list[parseInt(b.dataset.i)]; resolve(f ? f.slug : null); }; });
  });

  // ---------- in and out ----------
  const done = () => {
    if (window.FX && FX.invalidate) FX.invalidate();
    if (typeof refreshSheet === 'function') { try { refreshSheet(); } catch (e) {} }
    if (typeof renderWeapons === 'function') renderWeapons();
    saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (window.Battle && Battle.render) Battle.render();
    // a druid in the air who leaves a flying form (or takes one that can't fly) falls (js/terrain.js)
    if (window.Terrain && Terrain.checkFalls) { try { Terrain.checkFalls(); } catch (e) { console.warn(e); } }
  };
  function row(f, a) {
    const d0 = (a.damage || [])[0] || { dice: '0', type: 'bludgeoning' };
    const m = /^(\d+(?:d\d+)?)([+-]\d+)?$/.exec(String(d0.dice).replace(/\s/g, '')) || [null, String(d0.dice), '0'];
    const rest = (a.damage || []).slice(1);
    return { id: newId(), name: a.name, ability: f.abilities.dex > f.abilities.str ? 'dex' : 'str', dmgDice: m[1], dmgType: capW(d0.type), isProf: true, range: a.kind === 'ranged' ? 'ranged' : 'melee',
      beast: { hit: parseInt(a.toHit) || 0, flat: parseInt(m[2]) || 0, extra: rest.filter(x => x.type !== d0.type).map(x => ({ dice: x.dice, type: x.type })), reach: parseInt(a.reach) || 5, range: Array.isArray(a.range) ? a.range.slice(0, 2) : null, note: a.onHit || '',
        more: rest.filter(x => x.type === d0.type).map(x => x.dice) } };
  }
  W.row = (slug, a) => { const f = formOf(slug); return f ? row(f, a) : null; };
  function restore(w) {
    const own = (w.own && w.own.weapons) || [];
    const added = (S.weapons || []).filter(x => !x.beast && !x.placeholder && !own.some(o => o.id === x.id));      // rows added while in the form stay
    S.weapons = own.concat(added);
    if (w.own && w.own.speed !== undefined) $('charSpeed').value = w.own.speed;
    delete S.fx.wild;
  }
  W.enter = slug => {
    const f = formOf(slug); if (!f) return false;
    if (!S.fx) S.fx = {};
    if (st()) restore(st());                                  // from one form straight into another
    S.fx.wild = { slug: f.slug, name: f.name, own: { weapons: (S.weapons || []).filter(x => !x.placeholder), speed: $('charSpeed').value } };
    S.weapons = f.attacks.map(a => row(f, a));
    $('charSpeed').value = speedText(f.speed);
    logMsg(`🐾 **${who()}** ${verbFor(who(), 'takes')} the form of a **${f.name}**: AC ${f.ac}, Speed ${speedText(f.speed)}${f.senses.length ? ', ' + f.senses.join(', ') : ''}. ${f.attacks.length ? 'Attacks: ' + f.attacks.map(atkText).join('; ') + '.' : 'It has no attack.'}${f.traits.length ? ' Traits: ' + f.traits.map(t => t.name).join(', ') + '.' : ''}${beastSpells() ? '' : ' No spells in this form.'}`);
    done(); return true;
  };
  W.leave = why => {
    const w = st(); if (!w) return false;
    restore(w);
    logMsg(`🐾 **${who()}** ${verbFor(who(), 'leaves')} the ${w.name} form${why ? ` (${why})` : ''}.`);
    done(); return true;
  };
  const INCAP = INCAP_CONDITIONS;
  let busy = false;
  W.sweep = () => {
    if (busy || !st() || summoned()) return;             // a summoned creature doesn't leave its form (js/summons.js)
    const on = c => (typeof isOn === 'function' ? isOn(c) : !!c);
    const hp = parseInt($('charHP').value) || 0;
    const inc = INCAP.find(k => on((S.conditions || {})[k]));
    if (hp <= 0 || inc) { busy = true; try { W.leave(hp <= 0 ? '0 Hit Points' : capW(inc)); } finally { busy = false; } }
  };
  // The Wild Shape button. go(opts) is the feature's own use: the use, the Bonus Action, the Temporary Hit Points.
  W.use = (opts, go) => {
    if (opts.auto) return go(opts);                            // a computer-run druid keeps to its spells
    const t = (S.trackers || []).find(x => x.name === 'Wild Shape');
    if (t && t.max > 0 && t.used >= t.max) return go(opts);    // none left: the usual refusal
    W.pick().then(slug => { if (!slug) return; if (go(Object.assign({}, opts, { economy: true }))) W.enter(slug); });
    return true;
  };

  // ---------- the numbers ----------
  W.score = (k, own) => { const f = W.form(); return f && f.abilities[k] !== undefined ? f.abilities[k] : own; };
  W.overlay = x => {
    const f = W.formFor(x); if (!f) return x;
    x.stats = Object.assign({}, x.stats, f.abilities); x.armor = ''; x.shield = false;
    return x;
  };
  W.weapon = (wp, w, p) => {
    if (!wp || !w || !w.beast || !p) return wp;
    const base = (p.mods[wp.ability] || 0);
    // a Tasha's sidekick's stat-block attack (js/sidekick.js): its bonus grows with its Proficiency Bonus and the ability's
    // modifier since it joined (w.beast.sk = { pb, ab, mod } at that time)
    const k = w.beast.sk, dm = k ? (p.mods[k.ab] || 0) - (parseInt(k.mod) || 0) : 0, dp = k ? p.pb - (parseInt(k.pb) || 2) : 0;
    wp.toHit += w.beast.hit + dp + dm - (base + (w.isProf === false ? 0 : p.pb));
    wp.dmgBonus += w.beast.flat + dm - base;
    wp.why = (wp.why || []).concat([k ? 'stat block' : 'Beast form']);
    // "9 (2d6 + 2) Bludgeoning damage, or 11 (2d8 + 2) ... if the seahorse moved 20+ feet straight toward the target immediately before the
    // hit" (a Giant Seahorse's Ram, a Goat's), "or 6 (1d8 + 2) if the target is Bloodied" (a Blood Hawk): the other dice when that holds,
    // else the plain ones (a Goat's: 1). Here for the foe targeted now; W.rePick at the hit, for the foe hit and the roll's Advantage.
    wp._alt = { dice0: wp.dmgDice, delta: 0 }; W.rePick(wp, w, {});
    return wp;
  };
  W.rePick = (wp, w, ctx) => {
    const A = wp && wp._alt, alt = A && w && w.beast ? altOf(w, ctx) : null; if (!alt) return;
    const d = alt.on ? alt.run : alt.base, delta = d ? d.flat - w.beast.flat : 0;
    wp.dmgDice = d ? d.dice : A.dice0; wp.dmgBonus += delta - A.delta; A.delta = delta;
  };
  const diceOf = s => { const m = /^(\d+(?:d\d+)?)([+-]\d+)?$/.exec(String(s).replace(/\s/g, '')); return m ? { dice: m[1], flat: parseInt(m[2]) || 0 } : null; };
  // The attack's other dice and whether their condition holds, as the monsters' side reads it (js/monsters.js M.altOf) with the ally's own
  // facts: its run-up, its Hit Points (the sheet on screen), the foe ctx.target (the one targeted when not given) and ctx.adv, the roll's.
  // { on, tag, run: the other dice, base: the plain damage when the row was built from the other dice (else null), text }
  const altOf = (w, ctx = {}) => {
    try {
      const slug = (st() || {}).slug || ((S.fx && S.fx.sidekick) || {}).slug, f = slug && w && w.beast ? formOf(slug) : null, act = f && f.attacks.find(a => a.name === w.name);
      if (!act || !(act.damage || []).some(x => x.alt && x.if) || !(window.Monsters && Monsters.altOf)) return null;
      const e = ctx.target || currentTarget(), g = e && (e.conditions || {}).grappled, hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0;
      const r = Monsters.altOf(null, act, { adv: ctx.adv, facts: { moved: ranNow() || 0, targetBloodied: !!e && e.hp * 2 <= e.maxHp, holds: isOn(g) && typeof g === 'object' && String(g.source) === String(P.activeId), bloodied: max > 0 && hp * 2 <= max, text: act.text } });
      const d = r && r.alt, run = d && diceOf(d.dice); if (!run) return null;
      return { on: r.on, tag: r.tag, run, base: r.plain ? null : { dice: r.base ? r.base.dice : '1', flat: 0 }, text: `${d.dice} if ${/^the target\b/.test(d.if) ? d.if : `it ${d.if.replace(/^the \w+ /, '')}`}` };
    } catch (x) { return null; }
  };
  // "Melee Attack Roll: +5 (with Advantage if the target is Grappled by the mimic)", "(... doesn't have all its Hit Points)", "(... during
  // the first round of each combat)": the Advantage in the attack's own line, for an ally in that stat block against foe e (a foe's own
  // is js/monsters.js M.attackMods). The reason for the log, or ''.
  W.attackAdv = (w, e) => {
    try {
      const slug = (st() || {}).slug || ((S.fx && S.fx.sidekick) || {}).slug, f = slug && w && w.beast ? formOf(slug) : null, act = f && f.attacks.find(a => a.name === w.name);
      if (!act || !e || !(window.Monsters && Monsters.lineAdv)) return '';
      const g = (e.conditions || {}).grappled;
      return Monsters.lineAdv(w.name, act.text, { holds: () => isOn(g) && typeof g === 'object' && String(g.source) === String(P.activeId), hurt: () => e.hp < e.maxHp });
    } catch (x) { return ''; }
  };
  const RUN_UP = /mov(?:ed|es) (?:at least )?(\d+)\+? (?:feet|ft\.?) (?:straight|in a straight line) toward/i;
  // The attack's rider as the monsters' side reads it (js/monsters.js riderOf): its hit text plus a 2014 run-up trait that names it
  // ("Charge", "Pounce": a Mountain Goat, a Deinonychus, a Crag Cat), and the run-up's extra dice. Read from the stat block at the
  // time of the hit, so a form, sidekick or summon saved before this still gets it.
  const riderOfW = w => {
    try {
      const slug = (st() || {}).slug || ((S.fx && S.fx.sidekick) || {}).slug, f = slug && w && w.beast ? formOf(slug) : null, act = f && f.attacks.find(a => a.name === w.name);
      const r = act && window.Monsters && Monsters.riderOf ? Monsters.riderOf(act, f.block) : null, base = (act && act.onHit) || '';
      return r ? Object.assign({ trait: r.text.startsWith(base) ? r.text.slice(base.length).trim() : '' }, r) : null;
    } catch (x) { return null; }
  };
  const noteOf = (w, r) => [w.beast.note || '', (r && r.trait) || ''].filter(Boolean).join(' ');      // the row's own hit text, then the trait's
  const sizeCap = s => { const sz = /\b(Tiny|Small|Medium|Large|Huge) or smaller\b/i.exec(s || ''); return sz ? SIZES.indexOf(sz[1].toLowerCase()) : null; };
  // feet run at this foe so far this turn (see the shortcut below), on its own turn in a fight; else null
  const ranNow = () => { const t = turnNow(); return t ? (t.move || 0) - (t.runFrom || 0) : null; };
  W.onHit = (w, crit, parts, lines, e, adv) => {
    if (!w || !w.beast) return;
    (w.beast.extra || []).forEach(x => { const r = rollDice(x.dice, !!crit); parts.push({ amount: r.total, type: String(x.type).toLowerCase(), text: `${r.text} ${capW(x.type)}` }); });
    const rd = riderOfW(w), ch = rd && rd.charge && !(rd.meleeOnly && w.range === 'ranged') ? rd.charge : null, ran = ch ? ranNow() : null;
    let more = (w.beast.more || []).slice();
    const alt = altOf(w, { target: e, adv });
    if (alt) { const i = more.indexOf(`${alt.run.dice}${alt.run.flat ? (alt.run.flat > 0 ? '+' : '') + alt.run.flat : ''}`); if (i >= 0) more.splice(i, 1); if (lines) lines.push(`*${w.name}: ${alt.text}${alt.on ? ` (${alt.tag}: rolled)` : ''}.*`); }
    if (ch) {
      // "takes an extra 3 (1d6) Piercing damage" after the run-up, for a foe the sentence allows ("a Medium or smaller creature")
      const i = more.indexOf(ch.dice); if (i >= 0) more.splice(i, 1);
      const cap = sizeCap((sentences(noteOf(w, rd)).find(x => /takes an (?:extra|additional) \d/.test(x)) || '')), type = ch.type || String(w.dmgType || '').toLowerCase();
      if (ran !== null && ran >= ch.feet && !(e && cap !== null && foeRank(e) > cap)) { const r = rollDice(ch.dice, !!crit); parts.push({ amount: r.total, type, text: `${r.text} ${capW(type)} (${ran} ft run-up)` }); }
    }
    // "Constitution Saving Throw: DC 12 ... Failure: 21 (6d6) Poison damage. Success: Half damage." (a Kamadan's Snakes; the monsters' side
    // is js/monsters.js M.onHit): the foe rolls the save, and the damage goes in with the hit's
    let saved = '';
    if (rd && rd.save && rd.dmg && !rd.gate && e && window.Spells && Spells.enemySave) {
      const sv = Spells.enemySave(e, rd.save.abil, rd.save.dc, 'effect', false); saved = ' (rolled)'; if (lines) lines.push(sv.line);
      if (!sv.ok || rd.half) rd.dmg.forEach(d => { const r = rollDice(d.dice), n = sv.ok ? Math.floor(r.total / 2) : r.total; parts.push({ amount: n, type: d.type, text: `${r.text}${sv.ok ? ' halved' : ''} ${capW(d.type)} (${sv.ok ? 'save made' : 'failed save'})` }); });
    }
    const own = alt && /^[,\s]*or \d/.test(w.beast.note || '') ? ((rd && rd.trait) || '') : noteOf(w, rd);      // ", or 2 (1d4) ... if the goat moved 20+ feet": said above
    const text = [own + (own ? saved : ''), more.length ? `Its stat block adds ${more.join(', ')} in some cases.` : ''].filter(Boolean).join(' ');
    if (text && lines) lines.push(`*${w.name}: ${text}*`);
  };
  // POUNCE: "If it moved at least 20 ft straight toward the target immediately before the hit, the target makes a DC 12 STR save or
  // have the Prone condition. If the target has the Prone condition, it can make another Claws attack against it as a Bonus Action."
  // (a Giant Lynx; the SRD's "moved 20+ feet straight toward it ... the target has the Prone condition" too.) For a sidekick, a
  // summoned creature or a Beast form on its own turn; the monsters' side is js/monsters.js M.onHit.
  // shortcut: the run-up is the movement spent this turn since its last hit, standing up or backing off (the app doesn't know the direction), upgrade if the map tracks paths per target
  const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
  const sentences = t => String(t || '').split(/(?<=\.)\s+/);
  // rd: the monsters' side reading (riderOfW). A trait's save in a sentence of its own hangs on the trait's run-up (rd.gate), and the
  // Bonus Action attack is the stat block's own name for it (rd.again: "one bite attack" is its Bite).
  const pounceOf = (note, rd) => {
    const RUN = /mov(?:ed|es) (?:at least )?(\d+)\+? (?:feet|ft\.?) (?:straight|in a straight line) toward/i, gate = rd && rd.gate && rd.gate.charge ? rd.gate.charge : 0;
    const s = sentences(note).find(x => (RUN.test(x) || gate) && /\bha(?:s|ve) the Prone condition/.test(x)); if (!s) return null;
    const sv = /DC (\d+) (STR|DEX|CON|INT|WIS|CHA) save or/.exec(s), ag = /can make (?:another|an?|one) ([A-Z][\w' ]*?) attack against it( as a Bonus Action)?/.exec(note);
    // again: the attacks it opens, in one Bonus Action (a Kamadan's Bite and Snakes), or at no cost when the text names none (the 2024 Allosaurus's Bite)
    return { feet: RUN.test(s) ? +RUN.exec(s)[1] : gate, dc: sv ? +sv[1] : 0, abil: sv ? sv[2].toLowerCase() : '', size: sizeCap(s), again: ag ? [ag[1]] : rd && rd.again && rd.again.length ? rd.again.slice() : null, free: !!ag && !ag[2] };
  };
  const turnNow = () => (S.combat && S.combat.active && window.Battle && Battle.myTurn && Battle.myTurn() ? Battle.turn() : null);
  const foeRank = e => { const d = window.Monsters && Monsters.def ? Monsters.def(e) : null, m = String((d && d.size) || e.size || '').toLowerCase(), i = SIZES.reduce((b, n, j) => (m.includes(n) ? j : b), -1); return i < 0 ? 2 : i; };   // unknown: Medium
  // after the hit's damage (js/features-ui.js attackWith): the save, Prone, and the Bonus Action attack it opens
  W.afterHit = (w, e, lines) => {
    try {
      const rd = w && w.beast ? riderOfW(w) : null, pn = w && w.beast && pounceOf(noteOf(w, rd), rd), t = (pn || (rd && rd.charge) || (w && w.beast && altOf(w))) && e ? turnNow() : null; if (!t) return;
      const ran = (t.move || 0) - (t.runFrom || 0); t.runFrom = t.move || 0;      // a run-up counts once: its extra dice (W.onHit) too
      if (!pn || ran < pn.feet || !(e.hp > 0)) return;
      const cs = e.conditions = e.conditions || {};
      if (!isOn(cs.prone)) {
        if (pn.size !== null && foeRank(e) > pn.size) { lines.push(`*${e.name} is too big for ${w.name} to knock it Prone.*`); return; }
        if (window.Situations && Situations.condImmune && Situations.condImmune(e, 'prone')) { lines.push(`🛡️ ${e.name} is immune to the Prone condition.`); return; }
        if (pn.dc && window.Spells && Spells.enemySave) { const sv = Spells.enemySave(e, pn.abil, pn.dc, 'effect', false); lines.push(`🐾 Pounce (${ran} ft run-up): ${sv.line}`); if (sv.ok) return; }
        cs.prone = { source: P.activeId }; lines.push(`🐾 ${e.name} is knocked **Prone**${pn.dc ? '' : ` (${ran} ft run-up)`}.`);
      }
      if (pn.again && (pn.free || !t.bonus)) t.pounce = { id: e.id, names: pn.again, free: pn.free };
    } catch (x) { console.error('WildShape.afterHit', x); }
  };
  // the Bonus Action attack a pounce opened, while its target is still down and Prone: { e, w, t } or null
  W.pounce = () => {
    const t = turnNow(), q = t && t.pounce; if (!q) return null;
    const e = S.enemies.find(x => String(x.id) === String(q.id)), ws = (q.names || [q.name]).map(n => (S.weapons || []).find(x => x.beast && x.name === n)).filter(Boolean);      // q.name: a turn saved before a pounce could open two attacks
    return e && e.hp > 0 && ws.length && isOn((e.conditions || {}).prone) ? { e, w: ws[0], ws, t, free: !!q.free, label: ws.map(x => x.name).join(' and ') } : null;
  };
  W.pounceRun = () => {
    const q = W.pounce(); if (!q) return false; delete q.t.pounce;
    logMsg(`🐾 **${who()}** ${verbFor(who(), 'pounces')}: ${q.ws.length > 1 ? `a ${q.ws.map(x => x.name).join(' and a ')}` : `one more ${q.w.name}`} attack against the Prone ${q.e.name}${q.free ? '' : ' as a Bonus Action'}.`);
    let out = null; q.ws.forEach(w => { if (q.e.hp > 0 && window.FX && FX.attackWith) out = FX.attackWith(w, { target: q.e, keepTurn: true, bonusAttack: !q.free }); });
    return out || true;
  };
  // A stat block's action that isn't an attack, as a button's run. "It springs up to 30 ft in a straight line and makes a bite attack
  // ..." (a Jaculi's Spring, a Maelephant Nomad's Reckless Charge: read by js/monsters.js M.lungesOf; the monsters' side is M.lunge) is
  // done on the ally's own turn in a fight, at the foe it targets: the move (its own: no Speed spent), then the attack with what the
  // text adds. The button's cost pays for it. Every other action, and that one outside a fight: note() says it, to apply by hand.
  // shortcut: the feet moved are the gap it closes on its target (the app keeps no direction), as M.lunge; upgrade if the map tracks paths
  // { L, e, w, grid, plan, gap, why } for special x at the foe targeted now; null: not a move-then-attack, or not on its own turn in a fight
  const lungePlan = (f, x) => {
    const L = (window.Monsters && Monsters.lungesOf ? Monsters.lungesOf(f.block) : []).find(l => l.name === x.name), t = L && turnNow(), e = t && currentTarget();
    const w = e && e.hp > 0 && S.enemies.includes(e) ? (S.weapons || []).find(y => y.beast && y.name === L.attack) : null;
    if (!w) return null;
    const reach = w.beast.reach || 5, grid = !!(window.BattleMap && BattleMap.active() && window.Terrain && BattleMap.feet(e, P.activeId) !== null);
    const plan = grid ? Terrain.reachPlan(P.activeId, e, reach) : null, gap = grid ? (plan ? plan.cost : Infinity) : Math.max(0, Range.dist(e) - reach);
    const stuck = gap > 0 && !Battle.speedNow() ? `${who()} can't move` : gap > 0 && isOn((S.conditions || {}).prone) ? `${who()} ${verbFor(who(), 'has')} to stand up first (Prone)` : gap === Infinity ? `there is no way to ${e.name}` : '';
    const why = stuck || (gap > L.feet ? `it would take ${gap} ft to reach ${e.name}, and ${L.name} covers ${L.feet} ft at most`
      : gap < L.min ? `it needs a ${L.min} ft run in a straight line, and ${e.name} is ${gap ? `only ${gap} ft out of reach` : 'already in reach'}` : '');
    return { L, e, w, grid, plan, gap, why, far: !stuck && gap > L.feet ? gap - L.feet : 0, walkTo: reach + L.feet };      // far: the feet to walk first so that it covers the rest
  };
  // A computer-run ally (FX.autoTurn, js/features-ui.js): its stat block's move-then-attack of that cost ('action' | 'bonus') that would go
  // at its target now, as a function to run; null: it has none, or not from here.
  // Too far for it: the ally walks up first on the movement it has left, only as far as lets it cover the rest (as the monsters' side:
  // js/monsters.js walkUp); when the movement doesn't get it there nothing moves, and it walks up with its attacks as before.
  // On the grid map the walk follows the map's path to the foe (walls, terrain, Opportunity Attacks on the way) and stops on the first
  // square from which the rest of that path is short enough; without the map it is one walk toward the foe (js/range.js walk).
  const walkUp = q => {
    if (!q.grid) return !!(window.Range && Range.walk && Range.walk(q.e, q.walkTo));
    const part = Terrain.cut(P.activeId, q.plan.path.slice(0, q.plan.path.findIndex(c => q.plan.cost - c.ft <= q.L.feet) + 1), Battle.moveLeft());
    if (!part.length || q.plan.cost - part[part.length - 1].ft > q.L.feet) return false;      // no square to stop on that is near enough
    Terrain.go(P.activeId, part, spent => {
      if (!spent) return; Battle.turn().move += spent; if (BattleMap.update) BattleMap.update();
      logMsg(`👣 ${who()} ${verbFor(who(), 'moves')} ${spent} ft toward ${q.e.name} (now ${Range.dist(q.e)} ft away).`);
    });
    return true;
  };
  W.autoLunge = cost => {
    try {
      const slug = (st() || {}).slug || ((S.fx && S.fx.sidekick) || {}).slug, f = slug ? formOf(slug) : null;
      const x = f && f.specials.find(y => {
        if (y.cost !== cost) return false; let q = lungePlan(f, y);
        if (q && q.far && q.far <= Battle.moveLeft() && walkUp(q)) q = lungePlan(f, y);
        return !!q && !q.why;
      });
      return x ? W.special(f, x, () => {}) : null;
    } catch (x) { return null; }
  };
  W.special = (f, x, note) => () => {
    const q = lungePlan(f, x);
    if (!q) { note(); return true; }
    const { L, e, w, grid, plan, gap, why } = q;
    if (why) { logMsg(`🚫 ${who()} can't use ${L.name}: ${why}.`); return false; }
    const strike = ran => {
      if (!(S.weapons || []).includes(w) || !(e.hp > 0)) { saveData(); return; }      // dropped on the way (an Opportunity Attack): the form is gone
      if (window.Range && Range.weaponCheck && !Range.weaponCheck(w, e).ok) { logMsg(`🚫 ${who()} ${verbFor(who(), 'is')} stopped short of ${e.name}: no ${w.name} attack.`); saveData(); return; }
      const adv = L.advMin !== null && ran >= L.advMin, fx = adv ? { name: `${L.name} (${ran} ft)`, mods: { attackersAdv: true } } : null, ex = w.beast.extra = w.beast.extra || [];
      logMsg(`🐾 **${who()}: ${L.name}**${x.cost === 'bonus' ? ' (Bonus Action)' : ''}: ${ran} ft at ${e.name}, then the ${w.name} attack${adv ? ' with Advantage' : ''}${L.extra || L.prone ? ` (a hit${L.extra ? ` deals ${L.extra.dice} ${L.extra.type} more` : ''}${L.extra && L.prone ? ' and' : ''}${L.prone ? ' knocks the target Prone' : ''})` : ''}.`);
      if (fx) (e.fxEffects = e.fxEffects || []).push(fx);
      if (L.extra) ex.push(L.extra);
      let res = null;
      try { res = FX.attackWith(w, { target: e, keepTurn: true, bonusAttack: true }); }      // not the Attack action
      finally { if (L.extra) ex.splice(ex.indexOf(L.extra), 1); if (fx && e.fxEffects) e.fxEffects = e.fxEffects.filter(y => y !== fx); }
      if (res && res.hit && L.prone && e.hp > 0 && !isOn((e.conditions = e.conditions || {}).prone)) {
        if (window.Situations && Situations.condImmune && Situations.condImmune(e, 'prone')) logMsg(`🛡️ ${e.name} is immune to the Prone condition.`);
        else { e.conditions.prone = { source: P.activeId }; logMsg(`🐾 ${e.name} is knocked **Prone** (${L.name}).`); }
      }
      saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (window.Battle && Battle.render) Battle.render();
    };
    if (!gap) strike(0);
    else if (grid) Terrain.go(P.activeId, plan.path, spent => { if (BattleMap.update) BattleMap.update(); strike(spent); });      // walls, terrain and Opportunity Attacks on the way
    else { if (window.Reactions && Reactions.theatreLeave) Reactions.theatreLeave(e, gap); e.dist = Range.dist(e) - gap; logMsg(`👣 ${who()} ${verbFor(who(), L.verb)} ${gap} ft toward ${e.name} (now ${e.dist} ft away).`); strike(gap); }
    return true;
  };
  W.reach = w => (w && w.beast ? (w.range === 'ranged' ? { ranged: true, reach: 0, normal: (w.beast.range || [60, 60])[0], long: (w.beast.range || [60, 60])[1], thrown: false } : { ranged: false, reach: w.beast.reach || 5, thrown: false, normal: 0, long: 0 }) : null);
  W.multi = () => { const f = W.form(); if (f) return f.multi || 0; const sk = S.fx && S.fx.sidekick; return sk ? parseInt(sk.multi) || 0 : 0; };   // a sidekick's Multiattack (js/sidekick.js)
  const beastSpells = () => { try { const p = window.FX ? FX.profile() : null; return !!(p && p.has && p.has('Beast Spells')) || (S.trackers || []).some(t => /^Beast Spells/.test(t.name)); } catch (e) { return false; } };
  // a spell that a feature lets you cast in a Wild Shape form (Circle of the Moon Spells: formCast in the pack), from its list at your class level
  const formSpell = s => { try { const p = window.FX ? FX.profile() : null; return !!(s && p && (p.list || []).some(e => e.def && e.def.formCast && Object.entries(e.def.spells || {}).some(([lv, names]) => (e.ctx ? e.ctx.level : charLevel()) >= +lv && [].concat(names).includes(s.name)))); } catch (e) { return false; } };
  W.blocked = s => (st() && !beastSpells() && !(formSpell(s) && !summoned()) ? (summoned() ? 'a summoned creature casts no spells' : 'no spells in Beast form') : '');
  W.extras = () => {
    const q = W.pounce(), pb = q ? [{ id: 'fx:Pounce', name: `Pounce: ${q.label}`, cost: q.free ? 'free' : 'bonus', own: true, icon: '🐾', text: `${q.e.name} is Prone after the run-up: ${q.ws.length > 1 ? `a ${q.ws.map(x => x.name).join(' and a ')}` : `one more ${q.w.name}`} attack against it${q.free ? ', at no cost' : ' as a Bonus Action'} (its stat block).`, run: W.pounceRun }] : [];
    const f = W.form(); if (!f) return pb;
    const out = summoned() ? pb : [...pb, { id: 'fx:Leave Beast form', name: 'Leave Beast form', cost: 'bonus', own: true, icon: '🐾', text: `Go back to your own shape. You are a ${f.name}.`, run: () => { W.leave('by choice'); return true; } }];
    f.specials.forEach(x => out.push({ id: `fx:Beast ${x.name}`, name: x.name, cost: x.cost, own: true, icon: '🐾', text: x.text, run: W.special(f, x, () => logMsg(`🐾 **${who()}** (${f.name}) ${verbFor(who(), 'uses')} **${x.name}**: ${x.text}`)) }));
    return out;
  };
  W.chipHTML = id => {
    let f = null;
    if (id === undefined || id === null || String(id) === String(P.activeId)) f = W.form();
    else { const m = typeof memberById === 'function' ? memberById(id) : null; f = m ? W.formFor(typeof memberData === 'function' ? memberData(m) : m.data) : null; }
    if (!f) return '';
    const sm = typeof memberById === 'function' ? memberById(id === undefined || id === null ? P.activeId : id) : null;
    if (sm && sm.summon) return '';                            // a summoned creature: its own chip (js/summons.js)
    const tip = `Beast form (Wild Shape): AC ${f.ac}, Speed ${speedText(f.speed)}${f.senses.length ? ', ' + f.senses.join(', ') : ''}. ${f.traits.map(t => `${t.name}: ${t.text}`).join(' ')}`;
    return `<span class="chip chip-good" title="${esc(tip)}">🐾 ${esc(f.name)} form</span>`;
  };

  // ---------- when it ends by itself ----------
  ['hpChanged', 'setCondition', 'switchMember'].forEach(n => wrap(n, function (o, a) { const res = o.apply(this, a); try { W.sweep(); } catch (e) {} return res; }));
  wrap('takeLongRest', function (o, a) { const res = o.apply(this, a); try { if (st() && !summoned()) W.leave('Long Rest'); } catch (e) {} return res; });
})();
