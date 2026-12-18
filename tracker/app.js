// Mobile character tracker: the Play page (your stats, attacks, spells, enemies, story) and the Character page.
// Saves to localStorage. Dice helpers live in tracker/logic.js (window.Tracker); what features and magic items
// change (AC, saves, to-hit, damage...) comes from the engine's profile, SRDEngine.features.derive(sheet).
(function () {
  const T = window.Tracker;
  const KEY = 'mobileTracker.v1';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const uid = () => Date.now() + Math.floor(Math.random() * 1e6);
  const E = window.SRDEngine, F = E.features, MONSTERS = E.MONSTERS || {}, HS = window.TrackerHost;
  // what the engine's programmed effects (tracker/host.js) can see: the enemies, the party, the round
  const env = () => ({ underwater: !!S.water, enemies: S.enemies, roster: S.roster.map(x => x.char), round: S.round, combat: !!S.combat, monsters: MONSTERS, saveOf: (ch, a) => saveOf(ch, P(ch), a), damageFoe: (e, parts) => damageFoe(e, parts),
    askHeroic: x => confirm(`${x.name} failed: a ${x.d20} on the d20, total ${x.total} against ${x.dc}.\n\nSpend Heroic Inspiration to roll the d20 again? The new roll stands.`) });
  const noteHtml = xs => (xs || []).filter(Boolean).length ? `<br><span class="small">✨ ${xs.filter(Boolean).map(esc).join('<br>✨ ')}</span>` : '';
  const DTYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
  const ABN = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };

  const blankChar = () => ({
    version: 3, name: '', className: '', subClass: '', race: '', bg: '', level: '1', ac: '10', speed: '30ft', hitDice: 'd8',
    hp: '10', maxHp: '10', tempHp: '0', stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saves: {}, skills: {}, expertise: {}, trackers: [], weapons: [], spells: [], inventory: [], notes: '',
    deathSaves: { successes: 0, failures: 0 }, conditions: {},
    spellSlots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { max: 0, used: 0 }])),
  });

  // The journal's lines are saved under their own key and only when they change (jDirty): they are most of a long campaign's
  // save, and the rest is written on every tap. Whatever adds, deletes or replaces lines sets jDirty.
  const JKEY = 'mobileTracker.journal'; let jDirty = false;
  let S = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.char) { s.roster = [{ char: s.char, riders: s.riders || [] }]; s.active = 0; delete s.char; delete s.riders; }   // saves from before the party
      if (s && s.roster && s.roster.length) { if (s.tab === 'log') s.tab = 'fight'; s.journal = s.journal || { day: 1, days: {}, entries: [] };
        // lines inside the main save: an older save or a campaign just imported. They win, and the first save moves them out.
        if (Array.isArray(s.journal.entries)) jDirty = true; else { let j = null; try { j = JSON.parse(localStorage.getItem(JKEY)); } catch (e) { /* a damaged journal doesn't cost the heroes */ } s.journal.entries = Array.isArray(j) ? j : []; }
        return s; }
    } catch (e) { /* fall through to a fresh state */ }
    jDirty = true;   // a fresh start: no older journal is left behind
    return { mode: 'auto', tab: 'fight', roster: [{ char: blankChar(), riders: [] }], active: 0, enemies: [], log: [], round: 1, journal: { day: 1, days: {}, entries: [] } };
  }
  // The campaign is turned into text once per save: the same text is what Undo compares and keeps, with the tab and dice mode put in front for storage.
  const body = () => JSON.stringify({ ...S, tab: undefined, mode: undefined, journal: { ...S.journal, entries: undefined } });
  const save = () => {
    const t = body(), head = JSON.stringify({ tab: S.tab, mode: S.mode }), jd = jDirty;
    // the journal first: if it doesn't fit, the main save (which may still hold an older save's lines) is left as it was
    try { if (jd) { localStorage.setItem(JKEY, JSON.stringify(S.journal.entries)); jDirty = false; } localStorage.setItem(KEY, head === '{}' ? t : `${head.slice(0, -1)},${t.slice(1)}`); } catch (e) { toast('Could not save: storage is full.'); } track(t, jd); };

  // ---------- undo ----------
  // Every save that changed the campaign (the tracker and the Solo state; not the tab or dice mode) keeps the state before it.
  // shortcut: the steps live in memory only, so a reload starts with none; keep them in storage if that matters.
  const UNDO_MAX = 30, undos = [];
  let now = null, inDlg = false;   // now: { t: the campaign as text, so: the Solo state as text, j: the journal's lines }; inDlg: a step was already recorded in the dialog that is open
  function track(t, jd) {
    const x = { t, so: localStorage.getItem('mobileTracker.solo') }, open = $('dlg').open; if (now && x.t === now.t && x.so === now.so && !jd) { if (!open) inDlg = false; return; }
    x.j = jd || !now ? S.journal.entries.slice() : now.j;   // a list of the same line objects, not a copy of their text
    // everything done while one dialog stays open (an attack: roll, damage, riders) is one Undo step
    if (now && !(inDlg && open)) { undos.push(now); if (undos.length > UNDO_MAX) undos.shift(); }
    inDlg = open; now = x; const b = $('undoBtn'); if (b) b.disabled = !undos.length;
  }
  function undo() {
    if (!undos.length) return toast('Nothing to undo.');
    const was = (S.log[0] || {}).text, x = undos.pop();
    S = Object.assign(JSON.parse(x.t), { tab: S.tab, mode: S.mode }); S.journal.entries = x.j.slice();
    if (x.so == null) localStorage.removeItem('mobileTracker.solo'); else localStorage.setItem('mobileTracker.solo', x.so);
    window.SoloUI.reload();
    if ($('dlg').open) $('dlg').close();   // its own close handler renders
    jAdd('mech', `↩ Undone${was && was !== (S.log[0] || {}).text ? `: ${was}` : ''}`);   // journal only, so the step stays readable
    inDlg = false; now = null; render(); toast('Undone.');   // now = null: the save in render starts from here without recording a step
  }
  const hid = c => c.id || (c.id = uid());   // a sheet's own id, given the first time something needs to point at it
  const HERO = () => S.roster[S.active] || S.roster[0];   // the hero (or sidekick) on screen
  const C = () => HERO().char;
  const auto = () => S.mode === 'auto';

  // ---------- log + toast ----------
  // Every log line also goes to the journal, on today's in-game day; Clear on the Play page leaves the journal alone.
  function log(text) { S.log.unshift({ t: Date.now(), text }); S.log = S.log.slice(0, 200); jAdd('mech', text); }
  const jAdd = (kind, text) => { jDirty = true; S.journal.entries.push({ t: Date.now(), day: S.journal.day, kind, text }); };
  let toastTimer;
  function toast(html) {
    const el = $('toast'); el.innerHTML = html; el.hidden = false; el.onclick = () => { el.hidden = true; };   // tap to dismiss: it covers the page for 6 s
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
  }
  // A d20 Test (check, save, Initiative) opens the roll dialog: an optional DC, Normal/Advantage/Disadvantage and an extra modifier.
  // why: Advantage from features or items. The hero's conditions and Exhaustion come from the rules engine's d20Modifiers.
  // kind and o go to the engine (Halfling Luck, Reliable Talent...): kind 'check'|'save'|'initiative', o { ability, skill, proficient, against }.
  let R = null;   // the roll dialog: { label, bonus, why, kind, o, cond, adv, dc, extra, res }
  const advSeg = cur => `<div class="seg" role="group" aria-label="Advantage">${['dis', 'normal', 'adv'].map(v => `<button data-act="adv" data-v="${v}" aria-pressed="${cur === v}">${{ dis: 'Disadvantage', normal: 'Normal', adv: 'Advantage' }[v]}</button>`).join('')}</div>`;
  const extraIn = v => `<label>Extra modifier <input id="rollExtra" placeholder="+2, -1, 1d4" value="${esc(v || '')}"></label>`;
  const extraFx = v => (v = String(v || '').replace(/\s/g, '')) ? [{ dice: v, src: 'extra' }] : [];
  const heroLooks = c => { const p = P(c), x = looks(c, p.senses); return Object.assign(x, { exhaustion: +c.exhaustion || 0, effects: x.effects.concat(HS.armorFx(c, p)) }); };   // worn armor counts in every d20 Test
  function d20Test(label, bonus, why = [], kind, o = {}) {
    const cond = E.rules.d20Modifiers(kind || 'check', heroLooks(C()), o), a = why.length || cond.adv.length;
    R = { label, bonus, why, kind, o, cond, adv: a && !cond.dis.length ? 'adv' : cond.dis.length && !a ? 'dis' : 'normal', dc: '', extra: '', res: null };
    renderRoll(); if (!$('dlg').open) $('dlg').showModal();
  }
  // The roll dialog's ability and tool boxes changed: the bonus and what applies to the roll follow.
  function rollWith(ab, tool) {
    const p = P(C()), o = R.o, pb = o.tool && o.tool.prof ? p.pb : 0, was = R.bonus - p.mods[o.ability] - pb;   // was: what is not the ability or the tool (skill proficiency, items)
    if (tool) Object.assign(o.tool, tool); o.ability = ab || o.ability;
    const why = (o.tool && o.tool.skill ? ['a skill that applies with the tool'] : []).concat(adv(p, 'check_' + o.ability, ...(o.skill ? ['skill_' + o.skill] : [])));
    const old = R; d20Test(R.label, was + p.mods[o.ability] + (o.tool && o.tool.prof ? p.pb : 0), why, 'check', o);
    R = Object.assign({}, old, { bonus: R.bonus, why: R.why, cond: R.cond, adv: R.adv }); renderRoll();   // the DC, what follows the roll and the rest stay
  }
  function renderRoll() {
    const cm = R.cond, b = R.bonus - cm.penalty, dc = parseInt(R.dc, 10), fx = (R.kind === 'save' || R.kind === 'check' ? P(C()).d20Dice(R.kind) : []).concat(extraFx(R.extra));
    const why = [R.why.length && `Advantage from ${R.why.join(', ')}`, cm.adv.length && `Advantage: ${cm.adv.join(', ')}`, cm.dis.length && `Disadvantage: ${cm.dis.join(', ')}`, cm.penalty && `-${cm.penalty} from Exhaustion`].filter(Boolean);
    let h = `<h2>${esc(R.label)}</h2>${cm.autoFail ? `<p class="instr">${esc(cm.autoFail)}.</p>` : ''}
      <label>DC <input id="rollDc" type="number" inputmode="numeric" min="1" max="40" placeholder="optional" value="${esc(R.dc)}"></label>
      <div class="chips">${[5, 10, 15, 20, 25, 30].map(n => `<button class="chip ${dc === n ? 'on' : ''}" data-act="rollDc" data-v="${n}">${n}</button>`).join('')}</div>
      ${R.kind === 'check' && R.o.ability ? `<div class="row gap wrap small"><label>Ability <select id="rollAbil" title="A skill can go with another ability when the situation calls for it">${T.ABILS.map(a => `<option value="${a}" ${a === R.o.ability ? 'selected' : ''}>${ABN[a]}</option>`).join('')}</select></label>
        ${R.o.tool ? `<label><input type="checkbox" id="rollToolProf" ${R.o.tool.prof ? 'checked' : ''}> Proficient with the tool</label><label><input type="checkbox" id="rollToolSkill" ${R.o.tool.skill ? 'checked' : ''}> A skill of yours applies too (Advantage)</label>` : ''}</div>` : ''}
      ${advSeg(R.adv)}${extraIn(R.extra)}`;
    if (why.length) h += `<p class="small muted">${esc(why.join('. '))}</p>`;
    if (R.res) h += `<p class="result">${R.res}</p>`;
    h += auto() ? (R.once && R.res ? '' : `<button class="primary wide" data-act="rollGo">${R.res ? 'Roll again' : 'Roll'} (d20 ${T.sign(b)})</button>`)
      : `<p class="instr">Roll <b>${R.adv === 'normal' ? 'd20' : '2d20, keep ' + (R.adv === 'adv' ? 'higher' : 'lower')} ${T.sign(b)}</b>${fxHint(fx)}${dc ? ` against DC ${dc}` : ''}</p>${R.once && R.res ? '' : `<div class="row gap"><label>The d20 you keep <input id="rollNat" type="number" inputmode="numeric" min="1" max="20" class="narrow"></label>${fx.length ? `<label>Extra dice <input id="rollFx" type="number" inputmode="numeric" class="narrow" title="${esc(fx.map(x => `${x.dice} ${x.src}`).join(', '))}: their total, minus for Bane"></label>` : ''}<button class="primary" data-act="rollGo">Enter</button></div><p class="small muted">Type what the dice show: the app adds your bonus and does the rest.</p>`}`;
    $('dlgBody').innerHTML = h;
  }
  // ---------- quick bar: dice roller and Oracle, from any page ----------
  let Q = null;   // { kind: 'dice'|'oracle', expr, r, q, res }
  function openQuick(kind) { Q = { kind, expr: (Q && Q.expr) || '1d20', r: null, q: '', res: null }; renderQuick(); if (!$('dlg').open) $('dlg').showModal(); }
  function renderQuick() {
    const r = Q.r;
    $('dlgBody').innerHTML = Q.kind === 'dice' ? `<h2>Dice</h2>
      <div class="chips">${[4, 6, 8, 10, 12, 20, 100].map(n => `<button class="chip" data-act="qDie" data-v="${n}">d${n}</button>`).join('')}</div>
      <div class="row gap"><input id="qExpr" value="${esc(Q.expr)}" placeholder="2d6+3" aria-label="Dice to roll" autocomplete="off"><button class="primary" data-act="qRoll">Roll</button></div>
      ${r ? `<p class="result"><b>${r.total}</b> <span class="muted">${esc(r.expr)}${r.rerolled ? `, ${r.rerolled} rerolled` : ''}</span></p>
        <p class="small muted">Tap a die to roll it again.</p><div class="chips">${r.dice.map((x, i) => `<button class="chip" data-act="qRe" data-i="${i}" aria-label="Reroll d${x.d}, now ${x.v}">${x.s < 0 ? '−' : ''}${x.v}<span class="muted small">/d${x.d}</span></button>`).join('')}${r.k ? `<span class="muted">${T.sign(r.k)}</span>` : ''}</div>` : ''}
      <button class="ghost wide" data-act="close">Done</button>`
      : `<h2>Oracle</h2><input id="qQ" value="${esc(Q.q)}" placeholder="Ask a yes/no question…" aria-label="Question">
      <div class="chips">${window.SoloUI.quick.likes().map(([k, l]) => `<button class="chip" data-act="qAsk" data-v="${k}" style="text-transform:none">${esc(l)}</button>`).join('')}</div>
      ${Q.res ? `<p class="solo-last"><b>${esc(Q.res.title)}</b><br>${esc(Q.res.text).replace(/\n/g, '<br>')}</p>` : ''}
      <button class="ghost wide" data-act="close">Done</button>`;
  }
  function quickAct(act, b) {
    if (act === 'qAsk') { Q.q = $('qQ').value.trim(); Q.res = window.SoloUI.quick.ask(Q.q, b.dataset.v); }
    else if (act === 'qRe') { T.reroll(Q.r, +b.dataset.i); log(`🎲 Reroll: <b>${Q.r.total}</b> <span class="muted">(${esc(Q.r.expr)}: ${esc(Q.r.text)})</span>`); }
    else {
      if (act === 'qDie') $('qExpr').value = '1d' + b.dataset.v;
      const r = T.diceRoll($('qExpr').value); Q.expr = $('qExpr').value;
      if (!r) return toast('Type dice like <b>2d6+3</b>.');
      Q.r = r; log(`🎲 <b>${r.total}</b> <span class="muted">(${esc(r.expr)}: ${esc(r.text)})</span>`);
    }
    renderQuick(); render();
  }

  function rollGo() {
    const c = C(), cm = R.cond, b = R.bonus - cm.penalty, dc = parseInt(R.dc, 10), vs = dc ? ` vs DC ${dc}` : '';
    if (cm.autoFail) R.res = `<b>${esc(R.label)}</b>${vs}: <b class="miss">fails</b> <span class="muted">(${esc(cm.autoFail)})</span>`;
    else {   // Bless and the extra modifier go in before the engine's features see the total (Tactical Mind, Dark One's Own Luck compare it to the DC)
      const list = (R.kind === 'save' || R.kind === 'check' ? P(c).d20Dice(R.kind) : []).concat(extraFx(R.extra)); let r0, fx;
      if (auto()) { r0 = T.rollD20(b, R.adv); fx = fxDice(list); }
      else {   // I roll: the same path, with the dice from the table
        const nat = parseInt(($('rollNat') || {}).value, 10), x = parseInt(($('rollFx') || {}).value, 10) || 0; if (!(nat >= 1 && nat <= 20)) return $('rollNat').focus();
        r0 = { nat, total: nat + b, rolls: [nat] }; fx = { total: x, text: x ? `${T.sign(x)} ${list.map(y => y.src).join(', ')}` : '' };
      }
      r0.total += fx.total;
      const r = R.kind ? HS.onD20(c, P(c), env(), R.kind, r0, dc ? Object.assign({ dc }, R.o) : R.o) : Object.assign({ note: '' }, r0);
      const ok = dc ? r.total >= dc : null, mode = { adv: ', Advantage', dis: ', Disadvantage', normal: '' }[R.adv];
      R.total = r.total; R.res = `<b>${esc(R.label)}</b>${vs}: ${r.total}${ok === null ? '' : ok ? ' <b class="hit">success</b>' : ' <b class="miss">failure</b>'} <span class="muted">(d20 ${r0.rolls.join('/')} ${T.sign(b)}${fx.text ? ', ' + esc(fx.text) : ''}${mode}${auto() ? '' : ', your dice'})</span>${noteHtml([r.note])}`;
    }
    if (R.kind === 'check') helpUsed(c, 'check');
    log(R.res); if (R.then && !cm.autoFail) R.then(R.total); renderRoll(); render();
  }

  // ---------- the actions menu: Dodge, Disengage, Help, Hide, Search, Study, Influence, Ready, Utilize ----------
  // A timed action effect is on c.effects ({ name, mods, by }): the rules engine reads it; it ends when the turn of the hero who made it (by) starts.
  const ACT_SKILLS = { Search: ['insight', 'medicine', 'perception', 'survival'], Study: ['arcana', 'history', 'investigation', 'nature', 'religion'], Influence: ['deception', 'intimidation', 'performance', 'persuasion', 'animal'] };
  const ACT_PLAIN = { Disengage: 'your movement provokes no Opportunity Attacks for the rest of the turn', Ready: 'name a trigger and what you do; it takes your Reaction when the trigger happens (a readied spell holds Concentration)', Utilize: 'uses a nonmagical object' };
  function renderActions() {
    const c = C(), p = P(c), others = S.roster.map((h, i) => [h.char, i]).filter(([x]) => x !== c), live = S.enemies.filter(e => e.hp > 0 && !e.out);
    const sk = k => `<button class="chip" data-act="actSkill" data-s="${k}">${esc(T.SKILL_NAMES[k] || k)} ${T.sign(skillBonus(c, p, k))}</button>`;
    // a feature that makes an action a Bonus Action (Cunning Action: Dash, Disengage, Hide): offered at that cost
    // bonusDash: true | 'Rage' (while that switch is on): Dash as a Bonus Action (Relentless Juggernaut)
    const bd = !p.has('Cunning Action') && p.list.find(e => !e.item && e.def.bonusDash && (e.def.bonusDash === true || isOn(c, e.def.bonusDash)));
    const quick = S.combat && p.has('Cunning Action') ? ['Dash', 'Disengage', 'Hide'] : S.combat && bd ? ['Dash'] : [], qb = n => quick.includes(n) ? `<button class="small" data-act="${n === 'Hide' ? 'actHide' : n === 'Dash' ? 'actDash' : 'actDo'}" data-v="${n}" data-b="1">${n}: Bonus Action (${bd ? esc(bd.name) : 'Cunning Action'})</button>` : '';
    $('dlgBody').innerHTML = `<h2>Actions</h2>${S.combat ? '<p class="small muted">Each one uses your action, unless it says Bonus Action. A roll you close before rolling gives the action back.</p>' : ''}
      <div class="row gap wrap"><button data-act="actDo" data-v="Dodge" title="Attacks against you by attackers you can see have Disadvantage and you have Advantage on DEX saves until your next turn">Dodge</button>${['Disengage', 'Utilize'].map(k => `<button data-act="actDo" data-v="${k}" title="${esc(ACT_PLAIN[k])}">${k}</button>`).join('')}
        <button data-act="actHide" title="DC 15 Stealth. On a success you are Invisible while hidden, and your total is the DC to find you">Hide</button></div>
      ${quick.length ? `<div class="row gap wrap">${quick.map(qb).join('')}</div>` : ''}
      <h3>Ready</h3><div class="row gap"><input id="readyText" placeholder="Trigger and what you do" aria-label="The trigger, and what you do when it happens"><button data-act="actDo" data-v="Ready" title="${esc(ACT_PLAIN.Ready)}">Ready</button></div>
      ${others.length ? `<h3>Help</h3><p class="small muted">Their next attack roll, or their next ability check, has Advantage: used up by that roll, or gone when your next turn starts. For a check you need proficiency in the skill or tool; for an attack you must be within 5 ft of the enemy.</p>${others.map(([x, i]) => `<div class="row gap"><span>${esc(x.name || 'Hero')}</span><button class="small" data-act="actHelp" data-i="${i}" data-v="attack">Attack</button><button class="small" data-act="actHelp" data-i="${i}" data-v="check">Check</button></div>`).join('')}` : ''}
      ${live.length ? `<h3>Grapple or Shove</h3><p class="small muted">An Unarmed Strike, in place of one attack: the target (no more than one size larger than you, within your reach) makes a STR or DEX save, its choice, against DC ${grabDC(c, p)}.</p>
        <div class="row gap"><select id="grabTo" aria-label="Target">${live.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div>
        <div class="row gap wrap"><button class="small" data-act="actGrab" data-v="grapple">Grapple</button><button class="small" data-act="actGrab" data-v="prone">Shove Prone</button><button class="small" data-act="actGrab" data-v="away">Shove 5 ft away</button></div>` : ''}
      ${Object.entries(ACT_SKILLS).map(([n, ks]) => `<h3>${n}</h3><div class="chips">${ks.filter(k => T.SKILLS[k]).map(sk).join('')}</div>`).join('')}
      <button class="ghost wide" data-act="close">Close</button>`;
  }
  const fxAdd = (to, name, mods) => { to.effects = (to.effects || []).filter(e => e.name !== name).concat({ id: uid(), name, mods: Object.assign({ name }, mods), by: hid(C()) }); };
  const fxEndBy = x => { const i = hid(x); S.roster.forEach(h => { if (h.char.effects) h.char.effects = h.char.effects.filter(e => e.by !== i); }); };
  const fxPills = c => (c.effects || []).length ? `<div class="chips cond-fx">${c.effects.map(e => `<span class="pill">${esc(e.name)}${/^Readied/.test(e.name) ? `<button class="small" data-act="fxUse" data-id="${e.id}">Do it (Reaction)</button>` : ''}<button class="ghost small" data-act="fxEnd" data-id="${e.id}" aria-label="End ${esc(e.name)}">✕</button></span>`).join('')}</div>` : '';
  // Help is used up by the roll it helps: kind 'attack' or 'check'
  const helpUsed = (c, kind) => { const n = (c.effects || []).length; c.effects = (c.effects || []).filter(e => !(/^Helped/.test(e.name) && (e.mods.adv || []).includes(kind))); if (c.effects.length < n) log(`${esc(c.name || 'Hero')}: the Help is used.`); };
  // Hiding ends with an attack roll or a spell with a Verbal component; magical invisibility (another source) stays
  const unhide = (c, why) => { if (T.condDrop(c, x => /^Hiding/.test(x.src)).length) log(`${esc(c.name || 'Hero')} is no longer hidden (${why}).`); };
  // Grapple and Shove (an Unarmed Strike's other two options): the save DC, and the escape DC of a grapple, is 8 + STR modifier + Proficiency Bonus
  const grabDC = (c, p) => 8 + p.mods.str + p.pb;
  const monCheck = (m, k) => Math.max(...k.map(a => m ? T.mod(m.abilities[a]) : 0));
  function actGrab(kind) {
    const c = C(), p = P(c), e = S.enemies.find(x => x.id == $('grabTo').value), m = monOf(e), dc = grabDC(c, p), who = esc(c.name || 'Hero'), what = { grapple: 'grapple', prone: 'shove', away: 'shove' }[kind];
    if (!e || !payTurn(c, 'attack', what)) return;
    unhide(c, 'an attack'); const bonus = Math.max(...['str', 'dex'].map(a => (m ? ((m.saves || {})[a] != null ? +m.saves[a] : T.mod(m.abilities[a])) : 0)));
    const land = () => { const out = kind === 'away' ? [`${e.name} is pushed 5 ft away`] : foeCondition(e, kind === 'grapple' ? 'grappled' : 'prone', kind === 'grapple' ? `${c.name || 'Hero'}'s grapple` : ''); if (kind === 'grapple' && (e.conditions || {}).grappled) e.grab = { dc, by: c.name || 'Hero' }; return esc(out.join('; ')); };
    let msg;
    if (auto()) { const r = T.rollD20(bonus), ok = r.total >= dc; msg = `<b>${who}</b> tries to ${what} ${esc(e.name)}: its save ${r.total} <span class="muted">(d20 ${r.rolls.join('/')} ${T.sign(bonus)})</span> vs DC ${dc}, ${ok ? 'it resists' : land()}.${!ok || kind !== 'grapple' ? '' : ` It can use its action to escape (DC ${dc}).`}`; }
    else msg = `<b>${who}</b> tries to ${what} ${esc(e.name)}: roll its STR or DEX save, <b>d20 ${T.sign(bonus)}</b>, against DC ${dc}. If it fails, tick ${kind === 'grapple' ? 'grappled' : kind === 'prone' ? 'prone' : 'nothing: it is pushed 5 ft'} on its card.`;
    log(msg); toast(msg); $('dlg').close();
  }
  function actDo(act, b) {
    const c = C(), who = esc(c.name || 'Hero'), ec = ecSnap(c), pay = n => payTurn(c, b.dataset.b ? 'bonus' : 'action', n);
    if (act === 'actGrab') return actGrab(b.dataset.v);
    if (act === 'actDash') { if (!pay('Dash')) return; turnOf(c).dash++; log(`<b>${who}</b> takes the Dash action as a Bonus Action.`); return $('dlg').close(); }
    if (act === 'actDo') { const n = b.dataset.v, rt = n === 'Ready' ? ($('readyText').value || '').trim() : ''; if (n === 'Ready' && !rt) return $('readyText').focus(); if (!pay(n)) return;
      if (n === 'Dodge') fxAdd(c, 'Dodging', { attackersDis: true, advSaves: ['dex'] });
      if (n === 'Ready') fxAdd(c, `Readied: ${rt}`, {});
      log(`<b>${who}</b> takes the ${n} action${b.dataset.b ? ' as a Bonus Action' : ''}${n === 'Ready' ? `: ${esc(rt)}. It takes their Reaction when the trigger happens; a readied spell spends its slot now and holds Concentration` : ACT_PLAIN[n] ? `: ${ACT_PLAIN[n]}` : ': attacks against them by attackers they can see have Disadvantage and they have Advantage on DEX saves until their next turn'}.`); return $('dlg').close(); }
    if (act === 'actHelp') { const x = S.roster[+b.dataset.i].char, k = b.dataset.v; if (!pay('Help')) return;
      fxAdd(x, `Helped (${k})`, { adv: [k] }); log(`<b>${who}</b> Helps ${esc(x.name || 'Hero')}: Advantage on their next ${k === 'attack' ? 'attack roll' : 'ability check'}.`); return $('dlg').close(); }
    const k = act === 'actHide' ? 'stealth' : b.dataset.s, p = P(c);
    if (!pay(act === 'actHide' ? 'Hide' : T.SKILL_NAMES[k])) return;
    d20Test(act === 'actHide' ? 'Hide (Stealth)' : T.SKILL_NAMES[k], skillBonus(c, p, k), adv(p, 'skill_' + k, 'check_' + T.SKILLS[k]), 'check', { ability: T.SKILLS[k], skill: k, proficient: !!c.skills[k] });
    R.ec = ec; R.once = true;   // the action comes back if the dialog is closed before the roll, and it pays for one roll
    if (act !== 'actHide') return;
    R.dc = '15'; R.then = total => { if (total < 15) return;
      T.condDrop(c, x => /^Hiding/.test(x.src)); T.condAdd(c, { k: 'invisible', src: `Hiding, DC ${total} to find` });
      log(`${who} is hidden: Invisible until they attack, cast a spell with a Verbal component, make a sound louder than a whisper, or are found (Perception DC <b>${total}</b>).`); };
    renderRoll();
  }

  // ---------- what features and items change ----------
  // The engine's profile of a sheet: AC, saves, Advantage, resistances, attacks... with features that are switched on
  // (c.fxOn) and magic items that are equipped (and attuned) counted in.
  function P(c = C()) {
    if (c.build && !c.choices) Object.assign(c, window.Build.derive(c.build, c));   // heroes built before the engine applied effects
    if (c.armorName == null && c.inventory) c.armorName = (i => (i ? i.name : ''))((w => w && c.inventory.find(i => T.armorOf(i.name) === w))(T.wornArmor(c)));   // sheets from before armor was an item you wear
    const p = F.derive(c), a = T.wornArmor(c);
    if (a && a.str && p.scores.str < a.str && !c.sidekick) p.speed = Math.max(0, p.speed - 10);   // armor heavier than your Strength carries: 10 ft slower
    return p;
  }
  // Party auras (Aura of Protection, Aura of Courage): another party member who is up counts as close enough (the app has no map),
  // c.auraOut: you said this hero is too far from the others for their auras (10 ft; 30 ft from Paladin level 18). any: ignore that, to offer the switch.
  function auraOf(c, any) {
    const out = { save: 0, from: '', condImmune: [], by: {} }; if (c.auraOut && !any) return out;   // by: a bonus to some saves only (Gestalt Anchor: aura { save: 2, abil: ['int', 'wis', 'cha'] })
    S.roster.forEach(({ char: x }) => { if (x === c || !(+x.hp > 0)) return; const q = P(x);
      q.list.forEach(e => { const a = e.def.aura; if (!a) return;
        if (a.save && a.abil) a.abil.forEach(k => { out.by[k] = Math.max(out.by[k] || 0, F.scale(a.save, e.ctx || q.ctx) || 0); });
        else if (a.save) { const v = Math.max(1, F.scale(a.save, e.ctx || q.ctx) || 0); if (v > out.save) { out.save = v; out.from = `${x.name || 'Ally'}'s ${e.name}`; } }
        (a.condImmune || []).forEach(k => { if (!out.condImmune.includes(k)) out.condImmune.push(k); }); }); });
    return out;
  }
  const exh = c => 2 * (+c.exhaustion || 0);   // Exhaustion: -2 a level on d20 Tests (E.rules.d20Modifiers' penalty)
  const saveOf = (c, p, a) => (o => p.saveBonus(a) + o.save + (o.by[a] || 0))(auraOf(c));
  const adv = (p, ...keys) => [...new Set(keys.flatMap(k => p.advFor(k)))];
  const skillBonus = (c, p, s) => T.skillBonus(c, s) + (p.jack && !c.skills[s] ? Math.floor(p.pb / 2) : 0)
    + p.of('passiveBuff').filter(x => x.target === 'skill_' + s).reduce((n, x) => n + (x.mod ? Math.max(1, p.mods[x.mod] || 0) : p.val(x)), 0);   // mod: an ability (min +1); value: a flat bonus (Eyes of Deceit)
  // A sidekick's attacks keep its stat block's numbers; a hero's come from the engine (features, magic weapons).
  const wpOf = (c, p, w) => (c.sidekick ? null : F.weaponProfile(p, w));
  const toHit = (c, w, wp, p) => (wp ? wp.toHit + (+w.atkBonus || 0)
    : T.attackBonus(c, w) + (p ? p.of('toHit').filter(x => x.target === 'any' || x.target === T.weaponKind(w)).reduce((n, x) => n + p.val(x), 0) : 0));
  // A spell as the cast dialog needs it: the engine's entry, or one you typed in yourself (sp.custom).
  const spellDef = sp => (E.findSpell && E.findSpell(sp.name)) || (sp.custom ? { name: sp.name, level: +sp.level || 0, cantripScale: !+sp.level, castTimeText: 'Your own spell', text: sp.custom.text || '',
    attack: sp.custom.kind === 'attack' ? 'ranged' : undefined, save: T.ABILS.includes(sp.custom.kind) ? sp.custom.kind : undefined, saveHalf: !!sp.custom.half, concentration: !!sp.custom.conc,
    damage: sp.custom.dice ? [{ dice: sp.custom.dice, type: sp.custom.type || '' }] : [] } : null);
  // Concentration ends: a new Concentration spell, a failed save, 0 HP or Incapacitated (render checks), its duration, sleep, or you drop it.
  function endConcentration(c, why) {
    if (!c.concentrating) return; const k = concKey(c), gone = dropFx(f => f.conc === k);
    S.roster.filter(h => h.conc === k).forEach(h => { const i = S.roster.indexOf(h); gone.push(h.char.name);   // its summons leave, its forms end
      if (h.formOf != null) { S.active = i; leaveForm(); } else { S.roster.splice(i, 1); if (S.active > i || S.active >= S.roster.length) S.active = Math.max(0, S.active - 1); } });
    log(`Concentration on <b>${esc(c.concentrating)}</b> ends${why ? ` (${why})` : ''}.${gone.length ? ` It ends for ${esc(gone.join(', '))}.` : ''}`); c.concentrating = ''; c.concSlot = 0; c.concUntil = 0;
  }
  // Damage while concentrating: a CON save (the engine's DC, Advantage from War Caster and the like), rolled in Auto mode.
  function concentrationSave(c, damage) {
    if (!c.concentrating) return;
    if (+c.hp === 0) return endConcentration(c, '0 HP');
    const keep = P(c).of('keepConcentration').find(k => (!k.spell || sameName(k.spell, c.concentrating)) && (!k.school || ((E.findSpell && E.findSpell(c.concentrating)) || {}).school === k.school));   // school: Focused Conjuration if (keep) return log(`${esc(c.name || 'Hero')} keeps Concentration (${esc(keep.src || 'a feature')}).`);
    const dc = E.rules.concentrationDC(damage), o = { vs: ['concentration'], against: 'concentration', adv: c.concAdv && sameName(c.concAdv, c.concentrating) ? ['Extended Spell'] : [] };
    if (!auto()) { const d = HS.save(c, P(c), env(), 'con', dc, Object.assign({ dry: true }, o)), fx = P(c).d20Dice('save');   // I roll: asked now, so the spell ends (or not) without a trip to the sheet
      const ok = d.auto ? false : confirm(`${c.name || 'Hero'}: Concentration on ${c.concentrating}.\n\nRoll a CON save: ${d.mode === 'normal' ? 'd20' : `2d20, keep ${d.mode === 'adv' ? 'higher' : 'lower'},`} ${T.sign(d.bonus)}${fx.length ? `, ${fx.map(x => `${x.dice} ${x.src}`).join(', ')}` : ''}, against DC ${dc}.\n\nOK if it succeeds, Cancel if it fails.`);
      log(`<b>Concentration save</b> (${esc(c.concentrating)}) vs DC ${dc}: <b>${ok ? 'kept' : 'lost'}</b> <span class="muted">(your dice)</span>`); if (!ok) endConcentration(c); return; }
    const r = HS.save(c, P(c), env(), 'con', dc, o);
    const msg = `<b>Concentration save</b> (${esc(c.concentrating)}): ${r.total} <span class="muted">(${esc(r.text)})</span> vs DC ${dc}: <b>${r.ok ? 'kept' : 'lost'}</b>${noteHtml([r.note])}`;
    log(msg); toast(msg); if (!r.ok) endConcentration(c);
  }
  const spellAbil = (c, p) => c.spellAbility || ['int', 'wis', 'cha'].sort((x, y) => p.mods[y] - p.mods[x])[0];
  const abOf = (c, p, sp) => (sp && sp.ability) || spellAbil(c, p);   // a granted spell's own ability (a feat's, a species', a non-caster's feature)
  const itemDef = it => F.itemDef(it);
  const tracked = (c, name) => (c.trackers || []).find(t => +t.max > 0 && (t.name === name || t.name.startsWith(name + ':') || t.name === 'Feat: ' + name));
  const isOn = (c, name) => (c.fxOn || []).includes(name);

  const askDice = what => { const v = prompt(`${what}\n\nType the total you rolled.`); return v == null || isNaN(parseInt(v, 10)) ? null : Math.max(0, parseInt(v, 10)); };
  const left = t => +t.max - (+t.used || 0);
  // Heroic Inspiration on a die that is not a d20 (damage, healing, a Hit Die): offered when the lowest die is in its bottom third.
  // r: a T.roll result; returns it, or the roll with that die rolled again (and the Inspiration spent).
  function heroicDie(c, r, what) {
    const tr = tracked(c, 'Heroic Inspiration'), has = (c.hook || {}).heroic || (tr && left(tr) > 0), w = has && T.worstDie(r);
    if (!w || w.v * 3 > w.d || !confirm(`${what}: ${r.text} = ${r.total}.\n\nSpend Heroic Inspiration to roll the ${w.v} (a d${w.d}) again? The new roll stands.`)) return r;
    if ((c.hook || {}).heroic) c.hook.heroic = false; else tr.used = (+tr.used || 0) + 1;
    const x = T.rerollWorst(r); log(`${esc(c.name || 'Hero')} spends Heroic Inspiration: the ${x.was} on a d${x.d} becomes ${x.now}.`); return Object.assign({}, r, { total: x.total, text: x.text });
  }
  // A rider option that costs a spell slot (Divine Smite): its level, also read from older saves' labels ("Level 2 slot").
  const slotOf = o => +o.slot || +((/^Level (\d) slot/.exec(o.label || '') || [])[1]) || 0;
  const freeSmite = c => { const t = tracked(c, "Paladin's Smite"); return t && left(t) > 0 ? t : null; };
  const slotOpen = (c, n) => (n === 1 && !!freeSmite(c)) || Object.entries(c.spellSlots || {}).some(([l, s]) => +l >= n && +s.max - (+s.used || 0) > 0);
  // A feature's options: its own, or (Metamagic) the ones you learned, each costing Sorcery Points (Metamagic Adept: its own points),
  // and the ones other features add (a subclass's Channel Divinity, optionOf, addOption: F.extraOptions).
  const optionsOf = (c, d, p) => (d.metamagic ? [].concat((d.feat && ((c.choices || {})[d.name + ': metamagic'] || (c.choices || {})[d.name])) || (c.choices || {}).Metamagic || []).map(n => ({ name: n, text: F.METAMAGIC[n] || '', cost: { res: d.feat ? d.name : 'Font of Magic', n: parseInt(F.METAMAGIC[n], 10) || 1 } })) : d.options || [])
    .concat(p && !d.item ? F.extraOptions(p, d.name) : []);
  // What a feature's own use costs: use.cost, or a use of the feature it is an option of (cd: true, optionOf)
  const costOf = d => (d.use && d.use.cost) || (d.cd || d.optionOf || (d.cdOption && d.toggle) ? { res: d.optionOf || 'Channel Divinity', n: 1 } : null);
  // An item option with its own uses (an item without charges): what is left, kept on the inventory line
  const optLeft = (it, o, ctx) => F.scale(o.uses, ctx) - (+((it.optUsed || {})[o.name]) || 0);
  // A situation a button needs (when: docs/mechanics.md section 1): '' when it holds, else what is missing. Its buttons show only while it holds.
  // creature: a creature that summon (or spell) brought is up in the party; on: a switch (Wild Shape: in a form); bloodied; concentrating (true or a spell); tempHp.
  function notNow(c, w) {
    if (!w) return '';
    const party = S.roster.map(r => r.char).filter(x => x !== c && +x.hp > 0);
    const brought = k => party.some(x => sameName(x.summonedBy || '', k) || [].concat(((E.SUMMONS || {})[k] || {}).monster || []).includes((x.sidekick || {}).creature));
    if (w.creature && ![].concat(w.creature).every(brought)) return `needs ${[].concat(w.creature).join(' and ')} in the party`;
    if (w.on && ![].concat(w.on).some(n => isOn(c, n) || (n === 'Wild Shape' && c.form))) return `only while ${[].concat(w.on).join(' or ')} is on`;
    if (w.bloodied && !(+c.hp > 0 && +c.hp * 2 <= +c.maxHp)) return 'only while you are Bloodied';
    if (w.concentrating && !(c.concentrating && (w.concentrating === true || sameName(c.concentrating, w.concentrating)))) return `only while you concentrate${w.concentrating === true ? '' : ' on ' + w.concentrating}`;
    if (w.tempHp && !(+c.tempHp > 0)) return 'only while you have Temporary HP';
    return '';
  }
  // A feature's or option's situation: its when, a use that needs a switch (whenOn), or one that needs its pool empty (whenEmpty)
  const offNow = (c, d, o) => [d, o].filter(Boolean).map(x => notNow(c, x.when) || notNow(c, x.use && x.use.whenOn && { on: x.use.whenOn })
    || (x.use && x.use.whenEmpty && tracked(c, x.use.slotToRes) && left(tracked(c, x.use.slotToRes)) > 0 ? `only with no ${x.use.slotToRes} uses left` : '')).find(Boolean) || '';
  // The option buttons a row shows: an item's all; a feature's that are in reach at this level (the ones you learned, when it makes you pick), as long as they fit.
  function shownOptions(c, p, e) {
    const d = e.def, learned = d.pick ? [].concat((c.choices || {})[d.pick.key] || []) : null;
    const opts = optionsOf(c, d, p).map((o, i) => [o, i]).filter(([o]) => e.item || ((o.use || o.text) && (o.level || o.min || 1) <= p.level && (!learned || learned.includes(o.name) || !(d.options || []).includes(o)) && (e.item || !offNow(c, d, o))));
    return e.item || opts.length <= 12 ? opts : [];
  }
  const usable = u => !!u && !!(u.heal || u.tempHp || u.save || u.damage || u.cost || u.run || u.allyTempHp || u.teleport || u.slotToRes || u.resToSlot || u.alsoHeal || u.action || u.self || u.restore || u.slotBack || u.summon || u.weapon || u.item || u.names || u.castPick || u.attacks || u.hitDie || u.foe || u.party || u.exhaustion || u.roll || u.spendSlot || u.release || u.unstore || u.pickType || u.reactions || u.upgrade || u.hdBack || u.tempSpend || u.wildShape || u.stock);
  // The rows of "Features and items": every limited-use feature, every switch (Rage), every magic item with a use.
  function actionRows(c, p) {
    const rows = [], seen = new Set();
    (c.trackers || []).filter(t => +t.max > 0).forEach(t => {
      const e = p.list.find(x => !x.item && tracked(c, x.name) === t); if (e) seen.add(e);
      rows.push({ t, e });
    });
    p.list.forEach(e => {
      if (seen.has(e)) return; const d = e.def;
      if (!e.item && offNow(c, d) && !(d.toggle && isOn(c, e.name))) return;   // not in its situation: it shows once it is
      if ((d.cd || d.optionOf) && !d.toggle) return;   // a button on the feature it is an option of (Channel Divinity)
      if (e.item ? (e.itemDef.charges || d.use || d.options) : (d.toggle || usable(d.use) || (d.act && d.use && d.use.note) || shownOptions(c, p, e).some(([o]) => o.use || typeof o.cost === 'object'))) rows.push({ e });
    });
    return rows;
  }
  function actionRow(c, p, { t, e }) {
    const d = e ? e.def : {}, it = e && e.item, name = e ? e.name : t.name, ctx = e ? (e.ctx || p.ctx) : p.ctx;
    const pips = t && +t.max > 10 ? `<label class="row gap" style="margin:0"><input type="number" class="narrow" min="0" max="${+t.max}" value="${left(t)}" data-pool="${t.id}" aria-label="${esc(t.name)} left"><span class="muted">/ ${+t.max} left</span></label>`   // a big pool (Lay on Hands): a number, not 50 dots
      : t ? Array.from({ length: +t.max }, (_, i) => `<button class="pip ${i < (+t.max - (+t.used || 0)) ? 'on' : ''}" data-act="use" data-id="${t.id}" data-i="${i}" aria-label="${esc(t.name)} use ${i + 1}"></button>`).join('')
      : it && e.itemDef.charges ? Array.from({ length: e.itemDef.charges }, (_, i) => `<button class="pip ${i < (e.itemDef.charges - (+it.used || 0)) ? 'on' : ''}" data-act="charge" data-id="${it.id}" data-i="${i}" aria-label="${esc(name)} charge ${i + 1}"></button>`).join('') : '';
    const key = it ? `data-id="${it.id}"` : `data-n="${esc(name)}"`;
    let btns = '';
    const off = !it && e && offNow(c, d);   // not in its situation (when): no button yet, the row says what it waits for
    if (d.toggle && !(off && !isOn(c, name))) btns += `<button class="small ${isOn(c, name) ? 'primary' : ''}" data-act="toggle" data-n="${esc(name)}" aria-pressed="${isOn(c, name)}">${isOn(c, name) ? 'On' : 'Turn on'}</button>`;
    // a feature's own options (the ones you learned, when it makes you pick): a button each, as long as they fit
    const opts = e ? shownOptions(c, p, e) : [];
    // a pool that heals (Lay on Hands, Healing Light): type how much to spend
    if (t && d.pool && d.heals && !d.use) btns += `<input type="number" class="narrow" min="1" id="pool-${t.id}" placeholder="${d.poolDie ? 'Dice' : 'HP'}" aria-label="${esc(name)}: how ${d.poolDie ? 'many dice' : 'much'} to spend"><button class="small" data-act="poolHeal" data-id="${t.id}" data-n="${esc(name)}">Heal${d.poolDie ? ` (${d.poolDie} each)` : ''}</button>`;
    const up = o => (it && e.itemDef.charges && o.use && o.use.up ? Array.from({ length: o.use.up }, (_, k) => k + 1) : []);   // a wand's spell one level higher per extra charge
    if (opts.length) btns += opts.map(([o, i]) => `<button class="small" data-act="feat" ${key} data-o="${i}" title="${esc(o.text)}">${esc(o.name)}${o.cost > 1 ? ` (${o.cost})` : ''}${it && o.uses !== undefined ? ` (${optLeft(it, o, ctx)} left)` : ''}</button>`
      + up(o).map(k => `<button class="small ghost" data-act="feat" ${key} data-o="${i}" data-up="${k}" aria-label="${esc(o.name)} with ${k} more charge${k > 1 ? 's' : ''}">+${k}</button>`).join('')).join('');
    else if (!off && d.use && !d.toggle) btns += `<button class="small" data-act="feat" ${key}>${d.use.summon ? 'Summon' : d.use.weapon ? ((c.weapons || []).some(w => w.from === name) ? 'Dismiss' : 'Conjure') : d.use.item ? 'Make' : d.use.heal ? `Heal ${esc(F.dice(d.use.heal, ctx))}` : d.use.damage ? `Use: ${esc(F.dice(d.use.damage.dice, ctx))}` : 'Use'}${d.use.cost && d.use.cost.res !== name ? ` (${d.use.cost.n} ${esc(d.use.cost.res)})` : ''}</button>`
      + up({ use: d.use }).map(k => `<button class="small ghost" data-act="feat" ${key} data-up="${k}" aria-label="${esc(name)} with ${k} more charge${k > 1 ? 's' : ''}">+${k}</button>`).join('');
    else if (!off && d.roll && !d.toggle) btns += `<button class="small" data-act="feat" ${key}>${auto() ? 'Roll' : 'Dice:'} ${esc(F.dice(d.roll, ctx))}</button>`;
    else if (!off && t && e && !it && !d.toggle && !(d.pool && d.heals) && +t.max <= 10) btns += `<button class="small" data-act="feat" ${key}>Use</button>`;   // spends a use (or its "or spend…" cost) and logs it
    const sub = t ? ({ long: 'Long Rest', short: 'Short Rest', shortOne: '1 back on Short Rest' }[t.recharge] || '') : it ? 'Magic item' : d.toggle ? 'Switch' : ''
    const subOff = off && !btns ? ` · ${off}` : '';
    return `<div class="res wrap"><div><b>${esc(t ? t.name : name)}</b><small class="muted">${esc(sub + subOff)}</small></div><div class="row gap wrap" style="margin:0">${btns}<div class="pips">${pips}</div></div></div>`;
  }
  // A feature's save DC: a number, 'spell', '12+PB' or '8+2*PB' (a flat number plus your PB), or abilities ('str|dex': 8 + PB + the higher)
  const useDc = (dc, c, p) => typeof dc === 'number' ? dc : /^\d+\+(\d\*)?PB$/.test(dc) ? parseInt(dc) + (parseInt(dc.split('+')[1]) || 1) * p.pb : 8 + p.pb + (dc === 'spell' ? (p.mods[spellAbil(c, p)] || 0) + p.spellDC : Math.max(...String(dc).split('|').map(a => p.mods[a] || 0)));
  // Press a feature's or item's button: pay what it costs, then heal, give Temporary HP, or say what it does.
  function useFeature(name, itemId, oi, up = 0, ask) {
    const c = C(), p = P(c), e = p.list.find(x => (itemId ? x.item && x.item.id == itemId : !x.item && x.name === name)); if (!e) return;
    const d = e.def, it = e.item, opt = oi != null ? optionsOf(c, d, p)[oi] || null : null, use0 = opt ? opt.use || {} : d.use || {}, ctx = e.ctx || p.ctx;
    if (use0.pickType && !(ask && ask.type)) {   // pickType 'longRest': one of your spent Long Rest uses (Sagacious Rest)
      const ts = use0.pickType === 'longRest' ? (c.trackers || []).filter(t => +t.max > 0 && +t.used > 0 && t.recharge === 'long').map(t => t.name) : use0.pickType;
      return ts.length ? typeAsk(name, itemId, oi, ts, use0.pickRoll) : toast(`<b>${esc(e.name)}</b>: no Long Rest use is spent.`); }   // pickType: [types]: which one first (Mystic Mark's Aegis); TYPE in the use is it
    const tmp = use0.tempSpend ? Math.min(+c.tempHp || 0, F.scale(use0.tempSpend, ctx)) : 0;   // tempSpend: Temporary HP spent (Crystalcasting); TEMP: how many
    if (use0.tempSpend && !tmp) return toast(`<b>${esc(e.name)}</b>: you have no Temporary HP to spend.`);
    let use = /SLOT|TYPE|TEMP|LAST/.test(JSON.stringify(use0)) ? Object.assign(JSON.parse(JSON.stringify(use0).replace(/\bLAST\b/g, String(+c.lastDealt || 0)).replace(/\bSLOT(?=d\d|\b)/g, String(+c.lastSlot || 1)).replace(/\bTYPE\b/g, (ask && ask.type) || '').replace(/\bTEMP\b/g, String(tmp))), tmp ? { tempSpend: tmp } : {}) : use0;   // SLOT: the slot level of your last spell (an afterCast button)
    if (use.slotBack && typeof use.slotBack !== 'number') use = Object.assign({}, use, { slotBack: F.scale(use.slotBack, ctx) });   // slotBack: 'pb' (up to your PB)
    if (it && /potion/i.test((e.itemDef || {}).type || '') && p.of('potionMax').length) use = Object.assign({}, use, { heal: use.heal ? String(F.diceMax(String(F.dice(use.heal, ctx)))) : 'CON' });   // potionMax: a healing potion heals its maximum, another one CON modifier (Potent Potioneer)
    const live = S.enemies.filter(x => x.hp > 0);   // programmed code (Beast's Strike...) rolls against a target: which one, and in I-roll mode your dice
    if ((use.run || (use.foe && !use.save && !use.damage)) && !ask && live.length && (live.length > 1 || !auto())) return runAsk(name, itemId, oi, live);
    const label = opt ? `${e.name}: ${opt.name}` : e.name;
    const why = !it && offNow(c, d, opt); if (why) return toast(`<b>${esc(label)}</b>: ${esc(why)}.`);
    if (typeof use.toggle === 'string' && isOn(c, use.toggle)) return toast(`<b>${esc(use.toggle)}</b> is already on.`);
    if (use.arm) return toast(`<b>${esc(label)}</b> is offered when you hit: pick it in the attack dialog.`);
    if (use.names) return namesAsk(e.name, use.names);
    if (use.weapon && (c.weapons || []).some(w => w.from === e.name)) { c.weapons = c.weapons.filter(w => w.from !== e.name); log(`<b>${esc(label)}</b>: the weapon is dismissed.`); return render(); }
    if (use.cunning) return toast(`<b>Cunning Strike</b> is offered with Sneak Attack when you hit.`);
    const ak = (opt && opt.act) || use.act || d.act; if (!payTurn(c, ak, `use ${label}`, { dry: true })) return;   // its action, Bonus Action or Reaction: paid once it goes ahead
    const x = { u: e, opt, use, label, env: ask && ask.target ? { target: HS.targetOf(ask.target, MONSTERS) } : live.length === 1 ? { target: HS.targetOf(live[0], MONSTERS) } : {} }, pre = HS.preUse(c, p, env(), x);   // once a turn, a pack's own checks
    if (pre.error) return toast(`<b>${esc(label)}</b>: ${esc(pre.error)}.`);
    if (pre.done) { payTurn(c, ak, label); const m = `<b>${esc(label)}</b>${noteHtml(pre.notes)}`; log(m); toast(m); return render(); }
    // a Spell Scroll names its spell: "Spell Scroll (Fireball)"
    const scroll = it && /^spell scroll/i.test((e.itemDef || {}).name || '') ? (/\(([^)]+)\)/.exec(it.name || '') || [])[1] : null, castDef = E.findSpell && E.findSpell(use.cast || scroll || '');
    if (it && /^spell scroll/i.test((e.itemDef || {}).name || '') && !castDef) return toast('Name the scroll after its spell to read it: Edit the line to "Spell Scroll (Fireball)".');
    // the cost: an item's charges (or the item itself), the feature's own uses, or another resource (Focus Points)
    const spec = (opt && typeof opt.cost === 'object' && opt.cost) || use.cost || (!opt && costOf(d)) || null;   // { res, n }: another resource pays (Focus Points, Sorcery Points, Channel Divinity)
    const cost = (spec ? spec.n : opt ? (opt.free ? 0 : +opt.cost || 1) : 1) + up;
    const pool = it ? (opt && opt.uses !== undefined ? { get left() { return optLeft(it, opt, ctx); }, spend: n => { it.optUsed = Object.assign({}, it.optUsed, { [opt.name]: (+((it.optUsed || {})[opt.name]) || 0) + n }); } }   // an option's own uses
      : opt && opt.uses === undefined && opt.free ? null : e.itemDef.charges ? { get left() { return e.itemDef.charges - (+it.used || 0); }, spend: n => { it.used = (+it.used || 0) + n; } } : null)
      : (t => t && { get left() { return +t.max - (+t.used || 0); }, spend: n => { t.used = (+t.used || 0) + n; } })(tracked(c, spec ? spec.res : e.name));
    let paidWith = '';
    if (pool && (cost || (opt && opt.uses !== undefined))) {
      if (pool.left < cost) { paidWith = altCost(c, d, use); if (!paidWith) return toast(`<b>${esc(label)}</b>: nothing left to spend. It comes back on a rest.`); }
      else pool.spend(cost || 1);
      // the last charge: "roll a d20, on a 1 it is destroyed" (def.spent 'd20'), or it is gone ('gone')
      if (it && e.itemDef.spent && pool.left <= 0) {
        const r = e.itemDef.spent === 'd20' ? (auto() ? T.roll('1d20').total : 0) : 1, why = e.itemDef.spentText || 'it is destroyed';
        if (r === 1) { c.inventory = c.inventory.filter(x => x !== it); log(`<b>${esc(it.name)}</b>: last charge${e.itemDef.spent === 'd20' ? ', d20 1' : ''}: ${esc(why)}.`); }
        else if (!r) toast(`<b>${esc(it.name)}</b>: last charge. Roll a d20: on a 1, ${esc(why)}.`);
        else log(`<b>${esc(it.name)}</b>: last charge, d20 ${r}: it holds.`);
      }
    }
    payTurn(c, ak, label); if (use.weapon || use.item) return makeAsk(e, use, label);
    if (use.wildShape) return openCreatures('wild');   // Adamantine Hide: a Wild Shape form as a Reaction (the form picker spends the use)
    const gave = useMore(c, p, use, ctx, ask && ask.target ? ask.target : live.length === 1 ? live[0] : null, label);   // weapon attacks it gives, Hit Dice, a mark on the target, an effect on the party
    if (gave.length && (use.castPick || use.summon || castDef || (!it && (use.save || use.damage || (use.heal && use.ally))))) log(`<b>${esc(label)}</b>: ${esc(gave.join('; '))}.`);
    if (use.stock) { if (gave.length) log(`<b>${esc(label)}</b>: ${esc(gave.join('; '))}.`); return stockAsk(e, use, label); }   // Stock Dungeon: keep a fallen creature, bring it back for one action
    if (use.castPick) return castPickAsk(e, use.castPick, label, '');
    if (use.release || use.unstore) return storedUse(c, p, e, use, label);
    if (use.summon) { log(`<b>${esc(label)}</b>${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}.`); return featSummon(e.name); }   // a feature that brings its creature
    if (use.extraAction && S.combat) { turnOf(c).extra++; turnOf(c).attacks = 0; }   // Action Surge: one more action
    if (it && (e.itemDef.use || {}).consumable) { it.qty = (+it.qty || 1) - 1; if (it.qty <= 0) c.inventory = c.inventory.filter(x => x !== it); }
    // a spell from an item (a wand's Fireball, a Spell Scroll): the cast dialog with the item's DC, attack and level, and no slot
    if (castDef) {
      const lv = (use.lvl || castDef.level) + up, sc = scroll ? [[13, 5], [13, 5], [13, 5], [15, 7], [15, 7], [17, 9], [17, 9], [18, 10], [18, 10], [19, 11]][Math.min(9, lv)] : null;
      if (castDef.concentration && !use.noConc) { endConcentration(c, `casting ${castDef.name}`); c.concentrating = castDef.name; c.concSlot = lv; }
      log(`<b>${esc(label)}</b>: casts ${esc(castDef.name)}${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}.`);
      A = { sp: { name: castDef.name, item: label }, def: castDef, lvl: lv, slots: [], slot: 0, paid: true, noConc: !!use.noConc, dc: use.dc || (sc && sc[0]), atk: use.atk != null ? use.atk : sc ? sc[1] : undefined,
        ally: S.active, hit: 1, targetId: (S.enemies.find(x => x.hp > 0) || {}).id || '', adv: 'normal', why: [], outcome: null, picks: [], dmgDone: false };
      renderAttack(); $('dlg').showModal(); return render();
    }
    // a feature that forces a save or deals damage (Breath Weapon, Howl), or heals someone else: the cast dialog, with its DC and type
    if (!it && (use.save || use.damage || (use.heal && use.ally))) {
      const dc = use.save ? useDc(use.save.dc, c, p) : 0;
      const type = use.damage ? (use.damage.type === 'ancestry' ? p.ancestry() || 'Fire' : use.damage.type || '') : '';
      const def = { name: label, level: 0, text: (opt && opt.text) || d.text || '', attack: use.attack || undefined, area: !!use.area, save: use.save && use.save.abil, saveHalf: !!(use.save && use.save.half), condition: (use.conditions || []).join(', '),
        damage: use.damage ? [{ dice: String(F.dice(use.damage.dice, ctx)), type }] : use.sear && p.has('Sear Undead') ? [{ dice: `${Math.max(1, p.mods.wis)}d8`, type: 'Radiant' }] : [], heal: use.heal ? { dice: String(F.dice(use.heal, ctx)), temp: !!use.healTemp } : undefined, drainTemp: use.drainTemp };   // Sear Undead: WIS-mod d8 Radiant to the Undead that fail
      log(`<b>${esc(label)}</b>${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}${dc ? `: ${ABN[use.save.abil]} save DC ${dc}` : ''}.`);
      A = { sp: { name: label, feature: true }, def, lvl: 0, slots: [], slot: 0, paid: true, dc, atk: use.atkAbil ? p.pb + Math.max(...String(use.atkAbil).split('|').map(a => p.mods[a] || 0)) : null, ally: S.active, hit: 1, targetId: (S.enemies.find(e => e.hp > 0) || {}).id || '', adv: 'normal', why: [], outcome: null, picks: [], dmgDone: false };
      renderAttack(); $('dlg').showModal(); return render();
    }
    const parts = [];
    // an option that switches a feature on (Sacred Weapon from Channel Divinity): that switch, paid here
    if (typeof use.toggle === 'string') return toggleFeature(use.toggle, paidWith || (spec ? spec.res : e.name));
    parts.push(...gains(c, p, use, ctx));
    if (use.roll) (Array.isArray(use.roll) ? use.roll : [use.roll]).forEach(x => { const dice = String(F.dice(x, ctx)); parts.push(auto() ? (r => `rolled <b>${r.total}</b> <span class="muted">(${esc(r.text)})</span>`)(T.roll(dice)) : `roll <b>${esc(dice)}</b>`); });   // a die to add somewhere (Combat Inspiration); a list: each rolled (Mystical Connection)
    if (use.cast) parts.push(`cast <b>${esc(use.cast)}</b>${use.dc ? ` (save DC ${use.dc})` : ''}`);
    if (use.damage) { const dice = String(F.dice(use.damage.dice, ctx)), ty = esc(use.damage.type || ''); parts.push(auto() ? (r => `<b>${r.total}</b> ${ty} damage <span class="muted">(${esc(r.text)})</span>`)(T.roll(dice)) : `roll <b>${esc(dice)}</b> ${ty} damage`); }
    if (use.save) { const dc = useDc(use.save.dc, c, p);
      parts.push(`${ABN[use.save.abil] || ''} save DC <b>${dc}</b>${use.save.half ? ' (half damage on a success)' : ''}${use.conditions ? `, or ${esc(use.conditions.join(', '))}` : ''}`); }
    if (!use.heal && !use.tempHp && !use.damage && (!opt || d.pick) && d.roll) { const dice = F.dice(d.roll, ctx); parts.push(auto() ? (r => `<b>${r.total}</b> <span class="muted">(${esc(r.text)})</span>`)(T.roll(dice)) : `roll <b>${esc(dice)}</b>`); }
    const more = HS.postUse(c, p, Object.assign(env(), ask ? yourDice(ask) : {}), x).concat(HS.useExtras(c, use, { round: S.round, label, allPact: p.has('Eldritch Master') }));   // Arcane Ward, Portent, slots for uses, Temp HP for allies, teleport; an effect on you, uses or a slot back
    more.unshift(...gave); const text = (opt && opt.text) || use.text || use.note || (!parts.length && !more.length && ((e.choice && e.choice.text) || d.text)) || '';
    const msg = `<b>${esc(label)}</b>${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}${parts.length ? ': ' + parts.join(', ') : ''}${text ? `<br><span class="small">${esc(text)}</span>` : ''}${noteHtml(more)}`;
    // Fleet Step: after another Bonus Action, Step of the Wind comes free
    const fleet = ak === 'bonus' && p.has('Fleet Step') && !/Step of the Wind/.test(label) ? '<div class="row gap" style="margin:4px 0 0"><button class="small" data-act="fleetStep">Also: Step of the Wind (Fleet Step)</button></div>' : '';
    log(msg); toast(msg + alsoOn(p, [e.name, opt && opt.name]) + fleet); render();
  }
  // Heal and Temporary HP of a use (rolled in Auto mode, else what to roll)
  function gains(c, p, use, ctx) {
    const amount = (expr, what, apply) => {
      const dice = String(typeof expr === 'number' ? expr : F.dice(expr, ctx));
      if (!auto() && /d/.test(dice)) return `roll <b>${esc(dice)}</b> and add it with the ${what} button`;
      const r = T.roll(dice); apply(r.total); return `<b>${r.total}</b> ${what === 'Heal' ? 'HP' : 'Temporary HP'} <span class="muted">(${esc(r.text)})</span>`;
    };
    const parts = [];
    if (use.heal) parts.push(amount(use.heal, 'Heal', n => { if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; HS.heal(c, p, n); if (use.healTemp) c.tempHp = Math.max(+c.tempHp || 0, n); }) + (use.healTemp && auto() ? ' and as many Temporary HP' : ''));   // healTemp: as many Temporary HP too (Potable Spellcraft)
    if (use.tempHp) parts.push(amount(use.tempHp, 'Temp', n => { c.tempHp = Math.max(+c.tempHp || 0, n + p.of('tempHpBonus').reduce((s, x) => s + F.scale(x.value, p.ctx), 0)); }));
    return parts;
  }
  // use.attacks: n weapon attacks that don't take the Attack action (Battle Magic's Bonus Action attack); use.hitDie: { n, bonus } spends your
  // Hit Dice and heals (Durable); use.foe: { cond, turns, name, mods, rounds } marks the target (mods.saveDis: Disadvantage on saves against you);
  // use.party: { name, mods, rounds, text } an effect on everyone in the party (type: only those of that creature type; companions: only creatures you brought).
  function useMore(c, p, use, ctx, foe, label) {
    const out = [];
    if (use.spendSlot) { const ss = c.spellSlots || {}, lv = Object.keys(ss).map(Number).sort((a, b) => a - b).find(l => l >= +use.spendSlot && +ss[l].max - (+ss[l].used || 0) > 0);
      if (lv) { ss[lv].used = (+ss[lv].used || 0) + 1; c.lastSlot = lv; out.push(`a level ${lv} spell slot spent`); } else out.push(`no level ${use.spendSlot}+ slot left: by hand`); }
    if (use.tempSpend) { c.tempHp = String(Math.max(0, (+c.tempHp || 0) - use.tempSpend)); out.push(`${use.tempSpend} Temporary HP spent`); }
    if (use.hdBack) { const k = use.hdBack === true ? +c.lastSlot || 1 : F.scale(use.hdBack, ctx); let n = k; const u = Object.assign({}, c.hdUsed);   // hdBack: Hit Dice regained (true: the slot spendSlot just spent)
      Object.keys(u).map(Number).sort((a, b) => b - a).forEach(dd => { const g = Math.min(n, +u[dd] || 0); u[dd] = (+u[dd] || 0) - g; n -= g; }); c.hdUsed = u; out.push(`${k - n} Hit Di${k - n === 1 ? 'e' : 'ce'} back`); }
    if (use.reactions && S.combat) { const t = turnOf(c); t.xr = F.scale(use.reactions, ctx); out.push(`${1 + t.xr} Reactions before your next turn`); }   // Extra Reaction
    if (use.attacks && S.combat) { const t = turnOf(c), n = F.scale(use.attacks, ctx) || 1; t.freeAtk = (+t.freeAtk || 0) + n; out.push(`${n} weapon attack${n > 1 ? 's' : ''} now (they don't take an action)`); }
    if (use.hitDie) { const o = use.hitDie, n = F.scale(o.n || 1, ctx) || 1, rs = [];   // roll: the dice are rolled for something else (Evocation Adept's damage); noCon: no CON modifier
      for (let i = 0; i < n; i++) { const x = hdPool(c).filter(y => y.left).sort((a, b) => b.die - a.die)[0]; if (!x) break;
        c.hdUsed = Object.assign({}, c.hdUsed, { [x.die]: x.max - x.left + 1 }); const r = T.roll(`1d${x.die}${o.roll || o.noCon || !p.mods.con ? '' : T.sign(p.mods.con)}`); rs.push(o.roll ? r : T.hdFloor(r, p.of('dieFloor'))); }
      const sum = rs.reduce((a, r) => a + r.total, 0) + (rs.length && o.bonus ? F.scale(o.bonus, ctx) : 0), txt = rs.map(r => r.text).join(', ');
      if (!rs.length) out.push('No Hit Dice left');
      else if (o.roll) out.push(`${rs.length} Hit Di${rs.length > 1 ? 'ce' : 'e'}: ${sum} (${txt})${o.roll === true ? '' : ` ${o.roll}`}`);
      else { HS.heal(c, p, Math.max(1, sum)); out.push(`${rs.length} Hit Di${rs.length > 1 ? 'ce' : 'e'}: heal ${Math.max(1, sum)} (${txt}${o.bonus ? ` + ${F.scale(o.bonus, ctx)}` : ''}) → ${c.hp} HP`); } }
    if (use.upgrade) { const u = use.upgrade, r = S.roster.find(h => h.char !== c && (h.char.sidekick || {}).creature && [].concat(u.monster).includes(h.char.sidekick.creature));   // Zoetic Theory: a summonBoost given to the creature you already have
      if (!r) out.push(`no ${[].concat(u.monster).join(' or ')} in the party`); else { const o = []; applyBoost(u, ctx, label, r.char, o); out.push(`${r.char.name}: ${o.filter(x => !/^\(/.test(x)).concat(u.note ? ['noted on its sheet'] : []).join(', ')}`); } }
    if (use.exhaustion && +c.exhaustion > 0) { const was = +c.exhaustion; c.exhaustion = use.exhaustion === 'all' ? 0 : Math.max(0, was - F.scale(use.exhaustion, ctx)); out.push(`Exhaustion ${was} → ${c.exhaustion}`); }
    if (use.foe && foe) { const f = use.foe, rounds = F.scale(f.rounds || f.turns || 1, ctx);
      if (f.cond) { T.condAdd(foe, { k: f.cond, src: f.name || label, rounds: f.turns ? +f.turns + 1 : 0 }); out.push(`${foe.name} is ${f.cond}${f.turns ? ' until the end of its next turn' : ''}`); }
      if (f.mods || f.name) { addFx(foe, { name: f.name || label, mods: f.mods || {}, text: f.text || '', until: S.round + rounds, turns: rounds }); out.push(`${foe.name}: ${f.name || label}${f.text ? ` (${f.text})` : ''}`); } }
    else if (use.foe && !use.save && !use.damage) out.push('No target: mark it by hand');
    if (use.party) { const f = use.party, rounds = F.scale(f.rounds || 10, ctx), xs = S.roster.map(h => h.char).filter(x => +x.hp > 0 && (f.self !== false || x !== c) && (!f.type || new RegExp(f.type, 'i').test(`${x.race || ''} ${x.type || ''}`)) && (!f.companions || (x.sidekick && x.sidekick.creature))).slice(0, f.max ? F.scale(f.max, ctx) : 99);
      xs.forEach(x => addFx(x, { name: f.name || label, mods: f.mods || {}, text: f.text || '', until: S.round + rounds, turns: rounds }));
      if (f.tempHp) { const v = F.scale(f.tempHp, ctx); xs.forEach(x => { x.tempHp = Math.max(+x.tempHp || 0, v); }); }
      if (f.heroic) xs.forEach(x => { (x.hook = x.hook || {}).heroic = true; });
      if (f.hpUp) { const v = T.roll(String(F.dice(f.hpUp, ctx))).total; xs.forEach(x => { const g = (x.spellFx || []).find(y => y.name === (f.name || label)); if (g) g.mods = Object.assign({}, g.mods, { maxHp: v }); x.hp = String(+x.hp + v); }); out.push(`+${v} HP maximum and HP`); }   // hpUp: dice, rolled once (Battle Sagas)
      out.push(`${f.name || label} on ${xs.map(x => x.name || 'Hero').join(', ') || 'nobody'}${f.tempHp ? ` (${F.scale(f.tempHp, ctx)} Temporary HP)` : ''}`); }
    return out;
  }
  // "When you use X, you can also Y" (alsoOn: 'X'): Y's button, offered with X's message
  const alsoOn = (p, names) => { const ys = p.list.filter(y => !y.item && [].concat(y.def.alsoOn || []).some(n => names.includes(n)));
    return ys.length ? `<div class="row gap" style="margin:4px 0 0">${ys.map(y => `<button class="small" data-act="${y.def.toggle ? 'toggle' : 'feat'}" data-n="${esc(y.name)}">Also: ${esc(y.name)}</button>`).join('')}</div>` : ''; };
  let RUN = null;
  // the dialog's close event clears it after the fact: what opens the next dialog waits for it
  const afterClose = f => { if (!$('dlg').open) return f(); $('dlg').addEventListener('close', () => f(), { once: true }); $('dlg').close(); };
  function typeAsk(name, itemId, oi, types, roll) {   // roll: a chip that rolls for it (Eyes of the Observer's d4)
    RUN = { name, itemId, oi, types: [].concat(types) };
    $('dlgBody').innerHTML = `<h2>${esc(name)}</h2><p class="small muted">${[].concat(types).every(t => /^(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)$/i.test(t)) ? 'Which damage type?' : 'Which one?'}</p><div class="chips">${[].concat(types).map(t => `<button class="chip" data-act="typePicked" data-t="${esc(t)}">${esc(t)}</button>`).join('')}${roll ? `<button class="chip" data-act="typePicked" data-t="">Roll 1d${[].concat(types).length}</button>` : ''}</div>
      <div class="row end"><button class="ghost" data-act="close">Cancel</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  // A spell held in a feature (Mystic Mark): c.stored[feature] = { spell, slot }. use.release casts it with no slot; use.unstore lets it go
  // (and with backSlot, or Rite of Return, its slot comes back).
  function storedUse(c, p, e, use, label) {
    const st = (c.stored || {})[e.name];
    if (!st) { toast(`<b>${esc(label)}</b>: no spell is held. Pick one first.`); return true; }
    c.stored = Object.assign({}, c.stored); delete c.stored[e.name];
    if (use.unstore) { const back = use.backSlot || p.has('Rite of Return'), ss = c.spellSlots || {};
      if (back && ss[st.slot] && +ss[st.slot].used > 0) ss[st.slot].used = +ss[st.slot].used - 1;
      log(`<b>${esc(label)}</b>: ${esc(st.spell)} is let go${back ? `; its level ${st.slot} slot comes back` : ''}.`); render(); return true; }
    const d = E.findSpell(st.spell); if (!d) return true;
    if (d.concentration) { endConcentration(c, `casting ${d.name}`); c.concentrating = d.name; c.concSlot = st.slot; }
    log(`<b>${esc(label)}</b>: ${esc(d.name)} is released (its level ${st.slot} slot was spent when it was held).`);
    A = { sp: { name: d.name, item: label }, def: d, lvl: st.slot, slots: [], slot: 0, paid: true, ally: S.active, hit: 1, targetId: (S.enemies.find(x => x.hp > 0) || {}).id || '', adv: 'normal', why: [], outcome: null, picks: [], dmgDone: false };
    renderAttack(); if (!$('dlg').open) $('dlg').showModal(); render(); return true;
  }
  function runAsk(name, itemId, oi, live) {
    RUN = { name, itemId, oi };
    $('dlgBody').innerHTML = `<h2>${esc(name)}</h2><label>Target <select id="runTo">${live.map(e => `<option value="${e.id}">${esc(e.name)} (AC ${esc(e.ac)}, ${e.hp} HP)</option>`).join('')}</select></label>
      ${auto() ? '' : `<p class="small muted">Type your rolls in the order they are made (left empty: the app rolls).</p><label>d20 rolls <input id="runD20" placeholder="e.g. 14, 7"></label><label>Damage rolls <input id="runDmg" placeholder="e.g. 9"></label>`}
      <div class="row end gap"><button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="runGo">Use it</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  // The rolls you typed, used in order by the feature's code before it rolls any itself.
  const yourDice = ask => { const q = k => String(ask[k] || '').split(/[,\s]+/).map(Number).filter(n => n > 0);
    const d20s = q('d20s'), dmgs = q('dmgs');
    return { rollD20: (b, adv) => d20s.length ? (n => ({ nat: n, total: n + b, rolls: [n] }))(d20s.shift()) : T.rollD20(b, adv), roll: (e, o) => dmgs.length ? (n => ({ total: n, text: `${n} (your roll)`, rolls: [] }))(dmgs.shift()) : T.roll(e, o) }; };
  // "Once per Long Rest, or spend a Rage use / a level 3+ slot / a Pact Magic slot to do it again": pays that instead. Returns what paid, or ''.
  function altCost(c, d, use) {
    const or = use.orCost || d.orCost, txt = String(d.text || '');
    if (or && (!or.needs || P(c).has(or.needs))) { const t = tracked(c, or.res); if (t && left(t) >= (or.n || 1)) { t.used = (+t.used || 0) + (or.n || 1); return `${or.n || 1} ${or.res}`; } }
    const m = /or (?:spend|expend) a (?:level (\d)\+? (?:spell )?slot|(Pact(?: Magic)?) slot)/i.exec(txt) || /or spend a (level \d+) slot/i.exec(txt);
    if (m) { const min = +m[1] || +String(m[1] || '').replace(/\D/g, '') || 1, lv = Object.keys(c.spellSlots || {}).map(Number).sort((a, b) => a - b).find(l => l >= min && +c.spellSlots[l].max - (+c.spellSlots[l].used || 0) > 0);
      if (lv) { c.spellSlots[lv].used = (+c.spellSlots[lv].used || 0) + 1; return `a level ${lv} spell slot`; } }
    const r = /or spend an? ([A-Z][\w' ]+?) (?:use|die)\b/.exec(txt); if (r) { const t = tracked(c, r[1].trim()); if (t && left(t) > 0) { t.used = (+t.used || 0) + 1; return `1 ${t.name}`; } }
    return '';
  }
  // Switch a feature on (paid: already paid by the option that turns it on) or off. On: its use's Temp HP or healing too (Form of Dread),
  // and with no uses left, its "or spend a slot / N points" cost.
  function toggleFeature(name, paid) {
    const c = C(), p = P(c), e = p.list.find(x => !x.item && x.name === name); c.fxOn = c.fxOn || [];
    if (isOn(c, name)) { c.fxOn = c.fxOn.filter(n => n !== name); log(`<b>${esc(name)}</b> ends.`); return render(); }
    const d = e ? e.def : {}, use = d.use || {}, cost = costOf(d), t = paid ? null : tracked(c, cost ? cost.res : name), n = cost ? cost.n : 1;
    // toggle.group + toggle.most: "choose up to N of these" (Shared Sentience's boons): another can't go on past the limit
    const grp = d.toggle && d.toggle.group, most = grp && d.toggle.most != null ? Math.max(0, F.scale(d.toggle.most, (e && e.ctx) || p.ctx)) : null;
    if (most != null) { const ons = p.list.filter(x => !x.item && x.def.toggle && x.def.toggle.group === grp && isOn(c, x.name)).map(x => x.name);
      if (ons.length >= most) return toast(`<b>${esc(name)}</b>: ${esc(grp)} allows ${most} at a time${ons.length ? `. Switch off ${ons.map(esc).join(' or ')} first` : ''}.`); }
    let paidWith = paid || '';
    if (!paid && !payTurn(c, d.act, `turn on ${name}`, { dry: true })) return;
    if (t) { if (left(t) < n) { paidWith = altCost(c, d, use); if (!paidWith) return toast(`<b>${esc(name)}</b>: no uses left.`); } else t.used = (+t.used || 0) + n; }
    if (!paid) payTurn(c, d.act, name);
    c.fxOn.push(name);
    const parts = gains(c, p, use, (e && e.ctx) || p.ctx);
    const msg = `<b>${esc(name)}</b> is on${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}${parts.length ? ': ' + parts.join(', ') : ''}. Its effects are counted in until you switch it off${d.toggle && d.toggle.endsOn === 'nextTurn' ? ' or end your turn' : ''}.`;
    log(msg); toast(msg + alsoOn(p, [name])); render();
  }

  // ---------- render ----------
  function render() {
    // Incapacitated (Stunned, Paralyzed, Petrified, Unconscious) ends Concentration, whatever set the condition
    S.roster.map(h => h.char).forEach(x => { const k = x.concentrating && T.CONDITIONS.find(k => (x.conditions || {})[k] && ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].includes(k)); if (k) endConcentration(x, k); });
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
    document.querySelectorAll('nav.bottom button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === S.tab ? 'page' : 'false'));
    ['sheet', 'fight', 'journal', 'solo'].forEach(t => { $('tab-' + t).hidden = S.tab !== t; });
    // the monster list (1,500+ names with packs) is built once, and again only when packs add monsters
    const n = Object.keys(MONSTERS).length; let dl = $('monsterList');
    if (!dl || +dl.dataset.n !== n) { if (!dl) { dl = document.createElement('datalist'); dl.id = 'monsterList'; document.body.appendChild(dl); } dl.dataset.n = n; dl.innerHTML = Object.values(MONSTERS).map(m => `<option value="${esc(m.name)}">`).join(''); }
    if (S.tab === 'sheet') renderSheet(); else if (S.tab === 'journal') renderJournal(); else if (S.tab === 'solo') window.SoloUI.render(); else renderFight();
    save();
  }

  function hpCard(c) {
    const max = HS.maxHp(c, P(c)); if (+c.hp > max) c.hp = max;   // an item that added Max HP is gone
    const hp = +c.hp || 0, pct = Math.max(0, Math.min(100, hp / max * 100));
    const ds = c.deathSaves || { successes: 0, failures: 0 };
    const bubbles = (kind, n) => [0, 1, 2].map(i => `<button class="pip ${i < n ? 'on' : ''} ${kind}" data-act="ds" data-kind="${kind}" data-i="${i}" aria-label="Death save ${kind} ${i + 1}" aria-pressed="${i < n}"></button>`).join('');
    return `<section class="card">
      <div class="row"><h2>Hit points${hp > 0 && hp * 2 <= max ? ' <span class="pill danger" title="Bloodied: half your Hit Points or fewer">Bloodied</span>' : ''}</h2><span class="big">${hp}<span class="muted">/${max}</span>${max !== +c.maxHp ? ` <span class="muted small">(${T.sign(max - +c.maxHp)} items, effects)</span>` : ''}${+c.tempHp ? ` <span class="temp">+${+c.tempHp} temp</span>` : ''}</span></div>
      <div class="bar"><span style="width:${pct}%"></span></div>
      <div class="row gap"><input type="number" id="hpAmt" inputmode="numeric" min="0" placeholder="Amount" aria-label="HP amount">
        <button data-act="hp" data-dir="dmg" class="danger">Damage</button><button data-act="hp" data-dir="heal">Heal</button><button data-act="hp" data-dir="temp" class="ghost">Temp</button></div>
      <div class="row gap small" style="margin:0"><select id="hpType" aria-label="Damage type"><option value="">Damage type</option>${DTYPES.map(t => `<option value="${t}">${t}</option>`).join('')}</select><label class="small"><input type="checkbox" id="hpAtk" checked> from an attack</label></div>
      ${hp === 0 ? `<div class="row gap wrap death"><span>Death saves</span><span>✓ ${bubbles('successes', ds.successes)}</span><span>✗ ${bubbles('failures', ds.failures)}</span>${ds.failures >= 3 ? '<span class="pill danger">Dead</span>' : ds.stable || ds.successes >= 3 ? '<span class="pill">Stable</span>' : `<button data-act="deathRoll">${auto() ? 'Roll' : 'Roll d20'}</button>`}</div>
        ${ds.failures < 3 && !ds.stable && ds.successes < 3 ? `<div class="row gap wrap small" style="margin:0">${S.roster.map((h, i) => [h.char, i]).filter(([x]) => x !== c && +x.hp > 0).map(([x, i]) => `<button class="small" data-act="stabilize" data-i="${i}"${(x.inventory || []).some(it => /healer.?s kit/i.test(it.name)) ? ' data-kit="1"' : ''}>${esc(x.name || 'Hero')}: ${(x.inventory || []).some(it => /healer.?s kit/i.test(it.name)) ? 'Healer\'s Kit' : 'Medicine DC 10'}</button>`).join('')}
          <button class="small ghost" data-act="defeat" title="A house rule, not in the rulebook: instead of dying, roll for what the defeat costs you">Defeat instead (house rule)</button></div>` : ''}` : ''}
    </section>`;
  }

  // ---------- Character page: who you are and what you carry ----------
  // Controls that packs' code puts on an inventory item (on.itemControls): every pack's are shown. Two packs using one label
  // are both kept, named by pack, and the clash is listed in Content packs.
  function packControls(c, it) {
    const all = E.content.emit('itemControls', { hero: c, item: it, isWeapon: !!(F.WEAPONS[it.name] || (itemDef(it) || {}).type === 'weapon' || (c.weapons || []).some(w => w.name === it.name)) }).flatMap(r => (Array.isArray(r.value) ? r.value : []).filter(x => x && x.label && typeof x.set === 'function').map(x => Object.assign({ pack: r }, x)));
    all.forEach(x => { const twin = all.find(y => y.label === x.label && y.pack.id !== x.pack.id); if (twin) { x.shown = `${x.label} (${x.pack.name})`; if (x.pack.id < twin.pack.id) E.content.note(x.pack.id, 'clash', x.label, `"${x.pack.name}" and "${twin.pack.name}" both add "${x.label}" to items; both are shown, each with its pack's name`); } });
    return all;
  }
  // What the hero has on, and what the armor itself costs them (SRD 5.2.1, Armor): the Character page says it, the rolls apply it.
  function armorLine(c, p) {
    const a = T.wornArmor(c), bad = [a && a.noisy && 'Disadvantage on Stealth', a && a.str && p.scores.str < a.str && `needs Strength ${a.str}: Speed −10 ft`,
      p.armorUntrained && 'no training in it: Disadvantage on Strength and Dexterity d20 Tests, and no spellcasting', c.shield && p.training && !p.training.shield && 'no Shield training: no AC from the Shield'].filter(Boolean);
    return `<b>Wearing:</b> ${a ? `${esc(c.armorName)}${c.armorName.includes(a.name.replace(/ Armor$/, '')) ? '' : ` (${esc(a.name)})`}` : 'no armor'}${c.shield ? ` and ${c.shieldName && c.shieldName !== 'Shield' ? esc(c.shieldName) : 'a Shield'}` : ''} · AC ${p.ac}${bad.length ? ` · ${bad.join('; ')}` : ''}`;
  }
  // Armor and shields in the inventory: by the pack entry's type or the name. A magic armor that can be any kind asks which (it.armorBase).
  const shieldIt = it => (itemDef(it) || {}).type === 'shield' || T.isShield(it.name), armorIt = it => !shieldIt(it) && ((itemDef(it) || {}).type === 'armor' || !!T.armorOf(it.name));
  const wearing = (c, it) => (shieldIt(it) ? !!c.shield && (c.shieldName == null || c.shieldName === it.name) : c.armorName === it.name);
  // Only what is on counts: the engine leaves out an item marked worn: false (a +1 armor in the pack adds nothing).
  const syncWorn = c => (c.inventory || []).forEach(i => { if (shieldIt(i) || armorIt(i)) i.worn = wearing(c, i); });
  // Armor or a Shield that left the inventory (sold, removed) comes off.
  function undress(c) {
    const has = n => (c.inventory || []).some(i => i.name === n), a = !!c.armorName && !has(c.armorName), sh = !!c.shield && !(c.shieldName == null ? (c.inventory || []).some(shieldIt) : has(c.shieldName));
    if (a || sh) { T.dress(c, P(c).mods.dex, a ? '' : c.armorName, c.shield && !sh, a ? null : T.wornArmor(c)); syncWorn(c); }
  }
  // Wear or take off armor, hold or put down a Shield: the AC follows, and the log says how long it takes.
  function wear(c, it) {
    const p = P(c), sh = shieldIt(it), cur = T.wornArmor(c), on = !wearing(c, it), mine = !sh && on && T.armorItem(it, itemDef(it));
    if (!sh && on && !mine) return toast(`Pick which armor ${esc(it.name)} is first.`);
    if (sh && !payTurn(c, 'action', `${on ? 'don' : 'doff'} a Shield`)) return;
    if (sh) c.shieldName = on ? it.name : null;
    const a = T.dress(c, p.mods.dex, sh ? c.armorName : on ? it.name : '', sh ? on : !!c.shield, sh ? cur : mine), was = on ? a : cur; syncWorn(c);
    log(`<b>${esc(c.name || 'Hero')}</b> ${sh ? `${on ? 'takes up' : 'puts down'} ${esc(it.name)} (the Utilize action)` : `${on ? 'puts on' : 'takes off'} ${esc(it.name)} (${on ? was.don : was.doff} minute${(on ? was.don : was.doff) > 1 ? 's' : ''})`}: AC ${P(c).ac}.${!sh && S.combat ? ' That is longer than a fight lasts: yours to rule.' : ''}`);
  }
  function itemRow(c, it) {
    const d = itemDef(it), magic = (d && !(d.use || {}).consumable) || /\+[1-3]\b/.test(it.name), off = it.equipped === false;
    return `<div class="res wrap"><div><b>${esc(it.name)}</b>${+it.qty > 1 ? ` × ${esc(it.qty)}` : ''}${d ? ` <small class="muted">${esc(d.rarity || '')}${d.attune ? ' · needs attunement' : ''}</small>` : ''}
        ${d && d.text ? `<details><summary class="small muted">What it does</summary><p class="small">${esc(d.text)}</p></details>` : ''}
        ${d && Array.isArray(d.choices) ? `<label class="small">Which one<select data-ichoice="${it.id}"><option value="">Pick…</option>${d.choices.map(o => `<option ${o.name === it.choice ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>` : ''}
        ${!c.sidekick && armorIt(it) && !T.armorItem(Object.assign({}, it, { armorBase: '' }), d) ? `<label class="small">Which armor<select data-abase="${it.id}" ${wearing(c, it) ? 'disabled' : ''}><option value="">Pick…</option>${Object.keys(T.ARMOR).map(n => `<option ${n === it.armorBase ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
        ${d && d.type === 'weapon' ? `<div class="row gap" style="margin:4px 0 0"><input id="base-${it.id}" list="weaponList" value="${esc((d.weapon || {}).base || '')}" placeholder="Which weapon? e.g. Longsword" aria-label="Base weapon for ${esc(it.name)}"><button class="small" data-act="itemAttack" data-id="${it.id}">Add attack</button></div>` : ''}
        ${packControls(c, it).map((x, i) => `<label class="small">${esc(x.shown || x.label)}${Array.isArray(x.options) ? `<select data-pctl="${i}" data-id="${it.id}"><option value="">None</option>${x.options.map(o => `<option ${String(o) === String(x.value) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input data-pctl="${i}" data-id="${it.id}" value="${esc(x.value == null ? '' : x.value)}">`}</label>`).join('')}</div>
      <div class="row gap" style="margin:0">${!c.sidekick && (shieldIt(it) || armorIt(it)) ? (on => `<button class="small ${on ? 'primary' : 'ghost'}" data-act="wear" data-id="${it.id}" aria-pressed="${on}">${shieldIt(it) ? (on ? 'Held' : 'Hold') : on ? 'Worn' : 'Wear'}</button>`)(wearing(c, it)) : ''}${magic ? `<button class="small ${off ? 'ghost' : 'primary'}" data-act="equip" data-id="${it.id}" aria-pressed="${!off}">${off ? 'Stowed' : 'Equipped'}</button>` : ''}
        ${d && d.attune ? `<button class="small ${it.attuned ? 'primary' : 'ghost'}" data-act="attune" data-id="${it.id}" aria-pressed="${!!it.attuned}">${it.attuned ? 'Attuned' : 'Attune'}</button>` : ''}
        ${T.lightOf(it.name) ? `<button class="small" data-act="light" data-id="${it.id}" title="${esc(T.lightOf(it.name).text)}, for ${T.lightOf(it.name).hours} hour${T.lightOf(it.name).hours > 1 ? 's' : ''}">Light</button>` : ''}
        ${!d && T.sellFor(it.name) ? `<button class="small" data-act="itemSell" data-id="${it.id}" title="Equipment sells for half its cost">Sell 1: ${T.coins(T.sellFor(it.name))}</button>` : ''}
        <button class="small ghost" data-act="itemDel" data-id="${it.id}" aria-label="Remove ${esc(it.name)}">✕</button></div></div>`;
  }
  // A weapon row for a magic weapon item: named after the item (the engine finds the item by its name inside the weapon's)
  function itemAttack(c, d, base) {
    const wi = F.WEAPONS[base], name = (d.weapon || {}).base || d.name.includes(base) ? d.name : `${d.name} ${base}`, ranged = wi.range !== 'melee';
    (c.weapons = c.weapons || []).push({ id: uid(), name, ability: ranged ? 'dex' : 'str', dmgDice: wi.dice, dmgType: wi.type, isProf: true, range: ranged ? 'ranged' : 'melee' });
    return name;
  }
  function renderSheet() {
    const c = C(), p = P(c);
    const sub = [c.race, (c.classes || []).length > 1 ? c.classes.map(k => `${k.className} ${k.level}${k.subClass ? ` (${k.subClass})` : ''}`).join(' / ') : c.className && `${c.className}${c.subClass ? ` (${c.subClass})` : ''}`, `Level ${T.level(c)}`].filter(Boolean).join(' · ');
    const features = (c.trackers || []).filter(t => !(+t.max > 0));
    $('tab-sheet').innerHTML = `
      <section class="card hero"><div class="row"><div><h1>${esc(c.name || 'New hero')}</h1><p class="muted">${esc(sub)}</p></div><div class="row gap" style="margin:0"><button class="ghost small" data-act="levelUp">Level up</button><button class="ghost small" data-act="edit">Edit</button></div></div></section>
      <section class="card"><h2>Party</h2>${[['hero', 'Heroes'], ['sidekick', 'Sidekicks (take class levels)'], ['companion', 'Companions (familiars, steeds, summons: at their stat block)']].map(([k, label]) => { const xs = S.roster.map((h, i) => [h, i]).filter(([h]) => window.Build.kindOf(h.char) === k);
        return xs.length ? `<h3>${label}</h3><div class="chips">${xs.map(([h, i]) => `<button class="chip ${i === S.active ? 'on' : ''}" data-act="hero" data-i="${i}" aria-pressed="${i === S.active}">${esc(h.char.name || 'New hero')}</button>`).join('')}</div>` : ''; }).join('')}
        <div class="row gap wrap"><button class="primary" data-act="newChar">New hero</button>${window.Build.sidekickClasses().length ? '<button data-act="sidekick">Add sidekick</button>' : ''}<button data-act="companion">Add companion</button>${Object.entries(E.SUMMONS || {}).filter(([n, x]) => x.feature && P(c).has(n)).map(([n]) => `<button data-act="featSummon" data-k="${esc(n)}">${esc(n)}</button>`).join('')}
        <button class="ghost" data-act="export">Export hero</button><button class="ghost" data-act="backup">Back up campaign</button><label class="button ghost">Import<input type="file" id="importFile" accept=".json" hidden></label>
        <button class="ghost" data-act="packs">Content packs (${window.Packs.count()})</button>
        <button class="ghost danger" data-act="removeHero">Remove ${esc(c.name || 'this hero')}</button></div></section>
      <section class="card"><h2>Skills <span class="muted small">tap to roll</span></h2><div class="skills">
        ${Object.keys(T.SKILLS).map(s => `<button data-act="skill" data-s="${s}" class="${c.expertise[s] ? 'exp' : c.skills[s] ? 'prof' : ''}"><span>${T.SKILL_NAMES[s]}${adv(p, 'skill_' + s).length ? ' ▲' : ''}</span><b>${T.sign(skillBonus(c, p, s))}</b></button>`).join('')}
        <button data-act="toolCheck" title="A check with a tool: your ability modifier, plus your Proficiency Bonus if you are proficient with it"><span>Tool check</span><b>${T.sign(p.mods.dex + p.pb)}</b></button>
      </div>${c.sidekick ? '' : (st => `<p class="muted small"><b>Strength ${st}</b> · Carry ${st * 15} lb · Push, drag or lift ${st * 30} lb (over ${st * 15} lb your Speed is 5 ft) · Long jump ${st} ft, high jump ${Math.max(0, 3 + p.mods.str)} ft after a 10 ft run (half from standing; each foot costs a foot of movement). For a Medium or Small hero: a Large one carries double, a Tiny one half.</p>`)(p.scores.str)}</section>
      <section class="card"><div class="row"><h2>Inventory and magic items</h2><span class="muted small">${+((c.currency || {}).gp) || 0} GP</span></div>
        <p class="muted small">Equip a magic item (and attune to it if it asks) and what it does is applied for you: AC, saves, attacks. Items with a use or charges get a button on the Play page. Attuned: ${p.attuned}/${p.attuneMax}.</p>
        ${c.sidekick ? '' : `<p class="small">${armorLine(c, p)}</p>`}
        ${(c.inventory || []).map(it => itemRow(c, it)).join('')}
        <div class="row gap"><input id="itemName" list="itemList" placeholder="Item, or pick a magic item" aria-label="Item name"><input id="itemQty" type="number" min="1" value="1" class="narrow" aria-label="Quantity"><button data-act="itemAdd">Add</button></div>
        <datalist id="itemList">${Object.values(E.ITEMS || {}).map(d => `<option value="${esc(d.name)}">`).join('')}</datalist>
        <datalist id="weaponList">${Object.keys(F.WEAPONS).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <label>Gold (GP)<input id="gp" type="number" min="0" step="any" value="${+((c.currency || {}).gp) || 0}"></label>
        <h3>Shop</h3>
        <div class="row gap"><input id="shopName" list="shopList" placeholder="Weapon, armor or gear" aria-label="Item to buy"><input id="shopQty" type="number" min="1" value="1" class="narrow" aria-label="How many"><button data-act="shopBuy">Buy</button></div>
        <datalist id="shopList">${Object.entries(T.PRICES).map(([n, gp]) => `<option value="${esc(n)}">${T.coins(gp)}</option>`).join('')}</datalist>
        <p class="muted small">Pays from this hero's gold at the 2024 PHB prices. Gear you bought sells back for half.</p></section>
      <section class="card"><h2>Downtime</h2>
        <div class="row gap"><select id="dtLife" aria-label="Lifestyle">${Object.entries(T.LIFESTYLES).map(([n, gp]) => `<option${n === (c.lifestyle || 'Modest') ? ' selected' : ''} value="${n}">${n}: ${gp ? T.coins(gp) + ' a day' : 'free'}</option>`).join('')}</select>
          <input id="dtDays" type="number" inputmode="numeric" min="1" value="1" class="narrow" aria-label="Days"><button data-act="dtSpend">Spend the days</button></div>
        <div class="row gap"><input id="dtMake" list="craftList" placeholder="Make an item, potion or scroll" aria-label="Item to make"><button data-act="dtMake">Make it</button></div>
        <datalist id="craftList">${Object.keys(T.PRICES).concat([2, 3, 4, 5, 6, 7, 8, 9].map(T.scrollName)).map(n => { const k = T.craft(n); return `<option value="${esc(n)}">${k.days} day${k.days > 1 ? 's' : ''}, ${T.coins(k.gp)}</option>`; }).join('')}</datalist>
        <p class="muted small">Days pass on the campaign clock and the lifestyle is paid from this hero's gold. Making an item takes a day for each 10 GP it costs, and materials worth half. It also needs the right tool proficiency, which is for you to check.</p></section>
      <section class="card"><div class="row"><h2>Situational features</h2><button class="ghost small" data-act="addRider">Add</button></div>
        <p class="muted small">Things like Sneak Attack or Divine Smite. They show up as options when you hit, and turn-limited ones reset when you tap End Turn.</p>
        ${HERO().riders.map(r => `<div class="res"><div><b>${esc(r.name)}</b> <small class="muted">${esc(r.appliesTo)} · ${esc({ turn: 'once a turn', short: 'once per Short Rest', long: 'once per Long Rest', none: 'no limit' }[r.limit])}${r.pool ? ` · ${r.pool - (r.spent || 0)}/${r.pool} left` : ''}${r.used ? ' · used' : ''}</small></div>
          <div class="row gap">${r.used || r.spent ? `<button class="small ghost" data-act="riderReset" data-id="${r.id}">Reset</button>` : ''}<button class="small ghost" data-act="riderDel" data-id="${r.id}" aria-label="Remove ${esc(r.name)}">✕</button></div></div>`).join('') || '<p class="muted small">None yet.</p>'}
      </section>
      ${features.length ? `<section class="card"><details><summary><h2>Features</h2></summary>${features.map(t => `<p><b>${esc(t.name)}</b> <span class="muted">${esc(t.desc || '')}</span></p>`).join('')}</details></section>` : ''}`;
  }

  // fold: in combat, an enemy whose turn it isn't shows as one line (name, HP, AC, conditions) that opens into the full card.
  function enemyCard(e, fold) {
    const m = monOf(e);
    const pct = Math.max(0, Math.min(100, e.hp / (e.maxHp || 1) * 100)), conds = Object.keys(e.conditions || {});
    const entry = (sec, a, i) => {
      const k = sec + i, l = T.foeLimit(a), lft = l ? l.n - foeUsed(e, k) : 1, cost = sec === 'legendaryActions' ? T.legendaryCost(a) : 0, out = lft <= 0 || (cost && legendLeft(e) < cost), ref = a.name !== 'Multiattack' && !/^Spellcasting/.test(a.name) && !attackish(a) && T.foeRef(m, a);
      const pill = !l ? '' : l.per === 'recharge' ? (lft <= 0 ? `<button class="pill small" data-act="foeRecharge" data-id="${e.id}" data-k="${k}" data-n="${esc(a.name)}" title="Mark it recharged">↻ ${l.min}${l.min < 6 ? '–6' : ''}</button>` : `<span class="pill">Recharge ${l.min}${l.min < 6 ? '–6' : ''}</span>`)
        : `<span class="pill">${Math.max(0, lft)}/${l.n}${l.per === 'rest' ? ' per rest' : l.per === 'long' ? ' per Long Rest' : ' a day'}</span>`;
      const btn = a.name === 'Multiattack' ? `<button class="small" data-act="foeMulti" data-id="${e.id}">Multiattack</button>`
        : !out && !/^Legendary Resistance/.test(a.name) && (attackish(a) || cost || l || ref) ? `<button class="small ghost" data-act="foeUse" data-id="${e.id}" data-sec="${sec}" data-i="${i}">${attackish(a) || ref ? 'Roll' : 'Use'}${cost > 1 ? ` (${cost})` : ''}</button>` : '';
      const casts = /^Spellcasting/.test(a.name) ? T.castGroups(a.text).map((g, gi) => `<div class="chips small"><span>${esc(g.label)}:</span>${g.spells.map(s => { const lft = g.n ? g.n - foeUsed(e, castKey(k, gi, s)) : 1; return `<button class="chip" data-act="foeCast" data-id="${e.id}" data-k="${k}" data-g="${gi}" data-s="${esc(s)}" ${lft > 0 ? '' : 'disabled'}>${esc(s)}${g.n ? ` <span class="muted">${Math.max(0, lft)}/${g.n}</span>` : ''}</button>`; }).join('')}</div>`).join('') : '';
      return `<p class="${out ? 'muted' : ''}"><b>${esc(a.name)}.</b> ${pill} ${esc(a.text)} ${btn}</p>${casts}`;
    };
    const list = sec => m[sec] && m[sec].length ? `<h4>${SECS[sec]}${sec === 'legendaryActions' && m.legendaryUses ? ` <span class="pill">${legendLeft(e)}/${m.legendaryUses}</span>` : ''}</h4>${m[sec].map((a, i) => entry(sec, a, i)).join('')}` : '';
    const ab = a => `<div><span>${ABN[a]}</span><b>${T.sign(T.mod(m.abilities[a]))}</b><small>${esc(m.abilities[a])}</small></div>`;
    const tag = fold ? 'details' : 'article';
    return `<${tag} class="card enemy ${e.hp <= 0 ? 'down' : ''}" id="foe-${e.id}" tabindex="-1"${fold ? ` data-keep="f${e.id}" ${OPEN.has('f' + e.id) ? 'open' : ''}` : ''}>
      ${fold ? `<summary class="foeline"><b>${esc(e.name)}</b><span class="pill">AC ${esc(e.ac)}</span>${hpMini(e.hp, e.maxHp, true)}${conds.map(k => `<span class="pill">${esc(k)}</span>`).join('')}</summary>` : ''}
      <div class="row"><div><h3>${esc(e.name)}</h3><small class="muted">${m ? `${esc(m.size)} ${esc(m.type)} · CR ${esc(m.cr)}` : 'Custom'}</small></div>
        <div class="row gap"><label class="small muted">Init <input type="number" class="narrow" value="${e.init != null ? esc(e.init) : ''}" data-act="foeInitIn" data-id="${e.id}" aria-label="${esc(e.name)} initiative"></label><span class="pill">AC ${esc(e.ac)}</span><button class="small ghost" data-act="foeDel" data-id="${e.id}" aria-label="Remove ${esc(e.name)}">✕</button></div></div>
        ${e.hp > 0 ? `<div class="row gap wrap small" style="margin:0">${mindRow(e)}${['fled', 'surrendered'].map(k => `<button class="small ghost" data-act="foeOut" data-id="${e.id}" data-v="${k}" aria-pressed="${e.out === k}" title="Out of the fight without being killed: it takes no more turns">${k === 'fled' ? 'Fled' : 'Surrendered'}</button>`).join('')}</div>` : ''}
      <div class="row"><span class="big">${e.hp}<span class="muted">/${e.maxHp}</span>${+e.tempHp ? ` <span class="small">+${esc(e.tempHp)} temp</span>` : ''}</span>${e.out ? `<span class="pill">${esc(e.out)}</span>` : ''}${e.hp > 0 && e.hp * 2 <= e.maxHp ? '<span class="pill danger" title="Bloodied: half its Hit Points or fewer">Bloodied</span>' : ''}${e.hp <= 0 ? `<span class="pill danger">Down</span><button class="small ghost" data-act="foeKO" data-id="${e.id}" title="A melee attack that drops a creature to 0 HP can knock it out instead">Knock out</button>` : ''}${conds.map(k => `<span class="pill">${esc(k)}</span>`).join('')}${(e.spellFx || []).map(f => `<span class="pill">✨ ${esc(f.name)}</span>`).join('')}</div>
      <div class="bar foe"><span style="width:${pct}%"></span></div>
      <div class="row gap"><input type="number" inputmode="numeric" min="0" placeholder="Amount" id="amt-${e.id}" aria-label="${esc(e.name)} HP amount">
        <button class="danger" data-act="foeHp" data-dir="dmg" data-id="${e.id}">Damage</button><button data-act="foeHp" data-dir="heal" data-id="${e.id}">Heal</button><button class="ghost" data-act="foeHp" data-dir="temp" data-id="${e.id}">Temp</button></div>
      <div class="row gap small" style="margin:0"><select id="ft-${e.id}" aria-label="${esc(e.name)} damage type"><option value="">Damage type</option>${DTYPES.map(t => `<option value="${t}">${t}</option>`).join('')}</select>${m && !S.combat ? `<button class="small ghost" data-act="foeTurn" data-id="${e.id}">Start of its turn</button>` : ''}</div>
      ${e.hp > 0 ? turnBar(e) : ''}
      ${e.hp > 0 && e.grab && (e.conditions || {}).grappled ? `<p class="small">Grappled by ${esc(e.grab.by)}. <button class="small" data-act="foeEscape" data-id="${e.id}">Escape (its action, DC ${e.grab.dc})</button> To let go, untick grappled.</p>` : ''}
      <details data-keep="c${e.id}" ${OPEN.has('c' + e.id) ? 'open' : ''}><summary class="small">Conditions${conds.length ? ` (${esc(conds.map(k => { const from = (e.condFx || []).filter(x => x.k === k && x.src).map(x => x.src); return from.length ? `${k}: ${from.join(' + ')}` : k; }).join(', '))})` : ''}</summary><div class="chips">${T.CONDITIONS.map(k => { const imm = m && (m.conditionImmune || []).some(x => String(x).toLowerCase() === k);
        return `<button class="chip ${conds.includes(k) ? 'on' : ''}" data-act="foeCondT" data-id="${e.id}" data-c="${k}" ${imm ? 'disabled title="Immune"' : ''}>${k}${imm ? ' (immune)' : ''}</button>`; }).join('')}</div></details>
      ${m ? `<details data-keep="s${e.id}" ${OPEN.has('s' + e.id) ? 'open' : ''}><summary>Stat block</summary>
        <p class="muted small">HP ${esc(m.hp)}${m.hpDice ? ` (${esc(m.hpDice)})` : ''} · Speed ${esc(Object.entries(m.speed || {}).map(([k, v]) => k === 'walk' ? `${v} ft` : `${k} ${v} ft`).join(', '))} · ${esc(m.senses || '')}</p>
        <div class="abils mini">${T.ABILS.map(ab).join('')}</div>
        ${[['Saves', Object.entries(m.saves || {}).map(([k, v]) => `${ABN[k]} ${T.sign(v)}`)], ['Skills', Object.entries(m.skills || {}).map(([k, v]) => `${T.SKILL_NAMES[k] || k} ${T.sign(v)}`)], ['Vulnerable', m.vuln], ['Resist', m.resist], ['Immune', [].concat(m.immune || [], m.conditionImmune || [])], ['Languages', m.languages && [m.languages]], ['Gear', m.gear && [m.gear]]]
          .filter(x => x[1] && x[1].length).map(([l, v]) => `<p class="small"><b>${l}</b> ${esc([].concat(v).join(', '))}</p>`).join('')}
        ${Object.keys(SECS).map(list).join('')}
      </details>` : ''}
      <textarea rows="2" placeholder="Notes, extra features…" data-act="foeNotes" data-id="${e.id}" aria-label="${esc(e.name)} notes">${esc(e.notes)}</textarea>
    </${tag}>`;
  }

  const hpMini = (hp, max, foe) => `<span class="hpmini"><span class="bar ${foe ? 'foe' : ''}" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, hp / (max || 1) * 100))}%"></span></span>${esc(hp)}/${esc(max)} HP</span>`;

  // ---------- active effects: spells and potions working on a creature for a while (Bless, Shield, Mage Armor, Bane, Hex...) ----------
  // A hero's c.spellFx and an enemy's e.spellFx: [{ name, mods, until, turns, conc }]. The engine's profile reads a hero's.
  // conc: "caster|spell", so the effect ends with that Concentration; until: the round it runs out (1 minute = 10 rounds).
  // A spell's duration in rounds ("1 minute" 10, "1 hour" 600); 0 when its text names none (Until dispelled, Instantaneous).
  const durRounds = d => { const m = /(\d+)\s*(round|minute|hour|day)/i.exec((d || {}).duration || ''); return m ? +m[1] * { round: 1, minute: 10, hour: 600, day: 14400 }[m[2].toLowerCase()] : 0; };
  const fxTurns = d => (d.effect || {}).turns || durRounds(d) || 10;
  const concKey = c => `${c.name || 'Hero'}|${c.concentrating || ''}`;
  const fxOf = d => ({ name: d.name + (d.choose && A && A.choice ? ` (${ABN[A.choice] || A.choice})` : ''), mods: (d.effect || {}).mods || {}, turns: fxTurns(d), until: S.round + fxTurns(d), conc: d.concentration ? concKey(C()) : '' });
  function addFx(x, f) { x.spellFx = (x.spellFx || []).filter(g => g.name !== f.name).concat(Object.assign({}, f)); }
  // Ends the effects (and the riders, holds and conditions they made) that pass test; returns who lost one.
  function dropFx(test) {
    const out = [];
    S.roster.forEach(h => { const x = h.char, n = (x.spellFx || []).length; x.spellFx = (x.spellFx || []).filter(f => !test(f)); if (x.spellFx.length < n) out.push(x.name || 'Hero');
      h.riders = (h.riders || []).filter(r => !(r.temp && test(r.temp))); });
    S.enemies.forEach(e => { const n = (e.spellFx || []).length; e.spellFx = (e.spellFx || []).filter(f => !test(f)); if (e.spellFx.length < n) out.push(e.name);
      (e.holds || []).filter(test).forEach(hd => { T.condDrop(e, x => x.src === hd.spell); out.push(e.name); }); e.holds = (e.holds || []).filter(hd => !test(hd)); });
    return [...new Set(out)];
  }
  const fxDice = HS.fxDice;   // a d20 test's extra dice from effects (Bless +1d4, Bane -1d4), rolled: { total, text }
  const fxHint = list => list.length ? ` <span class="muted">${esc(list.map(x => `${/^-/.test(x.dice) ? '' : '+'}${x.dice} ${x.src}`).join(', '))}</span>` : '';
  const foeFx = (e, k) => [].concat(...((e && e.spellFx) || []).map(f => (f.mods || {})[k] ? [{ dice: f.mods[k], src: f.name }] : []));
  // Does a spell fit a feature's filter (afterCast, castAs, dmgSwap)? castTime, slot (cast with one), school, spellClass, level range, cantrip, damage.
  const fitsCast = (a, d) => (!a.castTime || castKind(d) === a.castTime) && (!a.slot || A.slot > 0) && (!a.school || [].concat(a.school).includes(d.school))
    && (!a.spellClass || (d.classes || []).includes(a.spellClass) || (A.sp && A.sp.cls === a.spellClass)) && (d.level || 0) >= (a.minLevel || 0) && (d.level || 0) <= (a.maxLevel != null ? a.maxLevel : 9)
    && (!a.cantrip || !d.level) && (!a.damage || (d.damage || []).length > 0) && (!a.names || [].concat(a.names).some(x => sameName(x, d.name))) && (!a.self || /^self/i.test(d.range || '')) && (!a.dtype || (d.damage || []).some(x => sameName(x.type || '', a.dtype)));
  // dmgSwap: { types, on: 'weapon'|'unarmed'|'spell'|'any', spellClass, whenOn }: a damage type you may deal instead (Psychic Spells, Improved Circle Forms)
  const swapsFor = (c, d) => [...new Set((A.w ? (c.spellFx || []).filter(f => f.swapTo).map(f => f.swapTo) : []).concat(P(c).list.filter(e => !e.item && e.def.dmgSwap).flatMap(e => { const a = e.def.dmgSwap, on = a.on || 'any';
    if (a.whenOn && !isOn(c, a.whenOn) && !(a.whenOn === 'Wild Shape' && c.wildShape)) return [];
    const ok = A.sp ? !A.sp.feature && (on === 'any' || on === 'spell') && d && (!a.spellClass || fitsCast({ spellClass: a.spellClass }, d)) && (!a.school || [].concat(a.school).includes(d.school))
      : A.w && (on === 'any' || on === 'weapon' || (on === 'unarmed' && /unarmed/i.test(A.w.name)));
    return ok ? [].concat(a.types) : []; })))];
  const foeDis = e => !!(A && A.sp && e && (foeFxOn(e, 'saveDis').length || P(C()).list.some(x => !x.item && x.def.saveDis && (x.def.saveDis.self ? (C().conditions || {})[x.def.saveDis.self] : (e.conditions || {})[x.def.saveDis.target]))));   // a mark that gives Disadvantage on saves against your spells (Focused Strike)
  const foeFxOn = (e, k) => ((e && e.spellFx) || []).filter(f => (f.mods || {})[k]).map(f => f.name);
  // What casting a spell gives the caster: Temporary HP, more per slot level, and a note. A pack's spell says it itself: onCast: { tempHp, up, note }.
  const SPELL_XTRA = { 'False Life': { tempHp: '2d4+4', up: 5 } };
  // a creature to add: the spell's summon (a pack's spell: summon: {} when it names no stat block), else the SRD summoning spells by name; 2024 Conjure spells are areas, not creatures
  const summons = d => !!d.summon || !!(E.SUMMONS || {})[d.name] || /^(Find Familiar|Find Steed|Summon |Animate Dead|Create Undead|Giant Insect|Animate Objects)/.test(d.name);
  const smite = d => !!(d && (d.saveRider || /after (hitting|you hit)/i.test(d.castTimeText || '')));
  const sameName = (a, b) => String(a).replace(/’/g, "'") === String(b).replace(/’/g, "'");
  // At the end of a turn: effects that ran out, and enemies held by a spell repeat their save. In combat each part comes at its moment:
  // effects run out as a round ends, Heroism at its hero's turn start, a held enemy saves at the end of its own turn.
  const fxTick = () => fxExpire().concat(...S.roster.map(h => heroTemp(h.char)), ...S.enemies.map(holdSaves));
  function fxExpire() {
    S.roster.map(h => h.char).filter(x => x.concentrating && x.concUntil && x.concUntil <= S.round).forEach(x => endConcentration(x, 'its duration ran out'));
    const gone = dropFx(f => f.until && f.until <= S.round); return gone.length ? [`Effects ended: ${gone.join(', ')}`] : [];
  }
  // Time passes on the campaign clock (a rest, travel, an hour in the Journal): everything timed is that much closer to its end.
  // Durations are kept in rounds (10 a minute), so the clock's hours come off them here.
  // shortcut: a fight's own rounds do not move the clock (it counts whole hours), add an hour in the Journal after a long one.
  function ageFx(rounds) {
    if (!(rounds > 0)) return; const age = f => { if (f && f.until) f.until -= rounds; };
    S.roster.forEach(h => { (h.char.spellFx || []).forEach(age); (h.riders || []).forEach(r => age(r.temp)); if (h.char.concUntil) h.char.concUntil -= rounds; });
    S.enemies.forEach(e => { (e.spellFx || []).forEach(age); (e.holds || []).forEach(age); });
    const notes = fxExpire(); if (notes.length) log(esc(notes.join('; ')) + '.');
  }
  // Heroism: Temporary HP each turn
  const heroTemp = x => [].concat(...(x.spellFx || []).map(f => { const v = +(f.mods || {}).tempHpEachTurn || 0; if (v > (+x.tempHp || 0)) { x.tempHp = v; return [`${x.name || 'Hero'} has ${v} Temporary HP (${f.name})`]; } return []; }));
  function holdSaves(e) {
    const notes = [];
    (e.holds || []).slice().forEach(hd => {
      if (+e.hp <= 0) return; const m = monOf(e), bonus = m ? ((m.saves || {})[hd.abil] != null ? +m.saves[hd.abil] : T.mod(m.abilities[hd.abil])) : 0;
      if (!auto()) { notes.push(`${e.name} repeats its ${ABN[hd.abil]} save against ${hd.spell} (d20 ${T.sign(bonus)} vs DC ${hd.dc}): untick its conditions if it succeeds`); return; }
      const r = T.rollD20(bonus, m && hasTrait(m, 'Magic Resistance') ? 'adv' : 'normal'), x = fxDice(foeFx(e, 'saveBonusDice')), tot = r.total + x.total;
      if (tot >= hd.dc) { T.condDrop(e, x => x.src === hd.spell); e.holds = e.holds.filter(y => y !== hd); }
      notes.push(`${e.name} ${ABN[hd.abil]} save against ${hd.spell}: ${tot} vs DC ${hd.dc}, ${tot >= hd.dc ? 'it breaks free' : 'still held'}`);
    });
    return notes;
  }
  // A cast that lands: conditions (and the hold that repeats its save) and effects on the enemies that failed.
  function spellLands() {
    const d = A.def; if (!A.sp || !d) return;
    const ids = A.outcome === 'multi' ? (A.multi || []).filter(id => A.msaves[id] === 'fail') : ['hit', 'crit', 'fail'].includes(A.outcome) && targetNow() ? [targetNow().id] : [];
    const out = [], me = C();
    // a save spell that also works on you: once, not again on "Use again"
    if (d.effect && d.effect.who === 'self' && d.save && !(me.spellFx || []).some(f => f.name === fxOf(d).name)) { addFx(me, fxOf(d)); out.push(`${me.name || 'Hero'}: ${d.name}`); }
    ids.forEach(id => { const t = S.enemies.find(e => e.id == id); if (!t) return;
      if (d.condition) { out.push(...foeCondition(t, d.condition, d.name));
        const held = T.CONDITIONS.filter(k => (t.conditions || {})[k] && new RegExp(`\\b${k}\\b`, 'i').test(d.condition));
        if (held.length && d.save && !/instant/i.test(d.duration || '')) t.holds = (t.holds || []).filter(h => h.spell !== d.name).concat({ cond: held, abil: d.save, dc: atkNow().dc, spell: d.name, conc: d.concentration ? concKey(C()) : '', until: S.round + 10 }); }
      if (d.effect && d.effect.who === 'foes') { addFx(t, fxOf(d)); out.push(`${t.name}: ${d.name}`); } });
    if (out.length) { log(`${esc(out.join('; '))}.`); A.rollText = (A.rollText || '') + ` <span class="small">${esc(out.join('; '))}.</span>`; }
  }
  // A cast with no roll against a foe: effects on the allies picked (Bless, Haste) or yourself, Temporary HP, riders, a creature to add.
  function castExtras() {
    const c = C(), d = A.def, x = (d && (d.onCast || SPELL_XTRA[d.name])) || {}, out = [], up = Math.max(0, (A.slot || A.lvl) - ((d && d.level) || 0));
    if (!d) return out;
    if (d.effect && d.effect.who !== 'foes') { const who = d.effect.who === 'self' ? [S.active] : (A.fxTo || [S.active]);
      who.forEach(i => { const ch = S.roster[i] && S.roster[i].char; if (ch) { addFx(ch, fxOf(d)); out.push(`${ch.name || 'Hero'}: ${d.name}`); } }); }
    if (d.effect && d.effect.who === 'foes' && !d.save) (A.multi || [A.targetId]).forEach(id => { const t = S.enemies.find(e => e.id == id); if (t) { addFx(t, fxOf(d)); out.push(`${t.name}: ${d.name}`); } });
    if (x.tempHp) { const ch = (S.roster[(A.fxTo || [S.active])[0]] || HERO()).char, dice = x.tempHp + (up && x.up ? `+${up * x.up}` : '');
      if (auto() || !/d/.test(dice)) { const r = T.roll(dice); ch.tempHp = Math.max(+ch.tempHp || 0, r.total); out.push(`${ch.name || 'Hero'} has ${r.total} Temporary HP (${r.text})`); }
      else out.push(`Roll ${dice} and add it with the Temp button`); if (x.note) out.push(x.note); }
    const temp = { conc: d.concentration ? concKey(c) : '', until: S.round + fxTurns(d) }, oh = d.onHit;
    // a rider while the spell lasts (Hex, Hunter's Mark: Foe Slayer's die); it replaces an older one of the same name (the old Hunter's Mark preset)
    if (oh) { const p = P(c), dice = String(F.dice(Object.entries(oh.diceIf || {}).reduce((v, [f, x]) => (p.has(f) ? x : v), oh.dice), p.ctx)), t = String(oh.type || '').toLowerCase();
      HERO().riders = HERO().riders.filter(r => !sameName(r.name, d.name));
      if (dice) { HERO().riders.push({ id: uid(), name: d.name, appliesTo: oh.appliesTo === 'weapon' ? 'any' : oh.appliesTo || 'all', limit: oh.once === 'turn' ? 'turn' : 'none', ask: oh.ask || `While ${d.name} lasts.`,
        temp: Object.assign({ once: oh.once === 'hit' || undefined }, temp, { until: S.round + (oh.turns || fxTurns(d)) }), options: [{ label: `+${dice} ${oh.type || ''}`.trim(), dice, type: t }] });
        out.push(`${d.name} is offered on your hits while it lasts (+${dice} ${t})`); } }
    if (smite(d)) { const sd = T.spellDice(d, P(c).level, A.slot || A.lvl), dc = atkNow().dc;
      HERO().riders = HERO().riders.filter(r => r.name !== d.name).concat({ id: uid(), name: d.name, appliesTo: 'melee', limit: 'none', ask: 'Your next melee hit while it lasts.', temp: Object.assign({ once: true }, temp),
        options: [{ label: sd.dice ? `+${sd.dice} ${sd.type}` : d.name, dice: sd.dice || undefined, type: String(sd.type || '').toLowerCase(), note: d.save ? `${ABN[d.save]} save DC ${dc}. ${String(d.text || '').slice(0, 220)}` : '' }] });
      out.push(`${d.name} is ready: pick it in the attack dialog on your next hit`); }
    return out;
  }

  // Senses of the sheet and the engine, one per kind: the longest range (the species' Darkvision 60 ft and a feature's 120 ft)
  const senseList = xs => { const by = new Map(); xs.filter(Boolean).flatMap(x => String(x).split(/,\s*/)).forEach(x => { const k = /\+/.test(x) ? x : x.replace(/\d+\s*(ft\.?|feet)?/g, '').trim().toLowerCase(), n = +((/\d+/.exec(x) || [])[0]) || 0;
    if (!by.has(k) || n > by.get(k)[0]) by.set(k, [n, x.trim()]); }); return [...by.values()].map(v => v[1]); };
  // ---------- Play page: everything a fight needs, yours and theirs, then the story ----------
  function renderFight() {
    const c = C(), p = P(c), pb = p.pb;
    const slots = Object.entries(c.spellSlots || {}).filter(([, s]) => +s.max > 0);
    const caster = (c.spells || []).length || ((c.build || c.sidekick) && c.spellAbility);
    const au = auraOf(c), auAny = auraOf(c, true), hd = heroDef(c), defenses = [['Resist', [...new Set(hd.resist)]], ['Vulnerable', hd.vuln], ['Immune', [...new Set(hd.immune.concat(heroCondImmune(c)))]]].filter(x => x[1].length).map(([l, v]) => `<b>${l}</b> ${esc(v.join(', '))}`).join(' · ')
      + (au.save ? `${defenses0(hd) ? ' · ' : ''}<b>Saves +${au.save}</b> ${esc(au.from)}` : '');
    const rows = actionRows(c, p), ab = spellAbil(c, p);
    const attackRow = w => { const wp = wpOf(c, p, w); return `<button class="attack" data-act="attack" data-id="${w.id}"><b>${esc(w.name)}</b><span>${T.sign(toHit(c, w, wp, p))} to hit · ${esc(T.damageParts(c, w, [], wp).map(x => x.dice).join(' + '))} ${esc((wp || w).dmgType || '')}</span></button>`; };
    const foeTurn = S.combat && S.combat.cur[0] === 'e' && S.enemies.find(e => 'e' + e.id === S.combat.cur);   // on an enemy's turn its card comes first
    $('tab-fight').innerHTML = `${combatCard()}${foeTurn ? enemyCard(foeTurn) : ''}
      <section class="card hero"><div class="row"><div><h1>${esc(c.name || 'New hero')}</h1><p class="muted">${S.combat ? (myTurn(c) ? 'Your turn' : 'Waiting') : `Round ${S.round}`}${S.roster.length > 1 ? ` · <span class="chips inline">${S.roster.map((h, i) => `<button class="chip ${i === S.active ? 'on' : ''}" data-act="hero" data-i="${i}" aria-pressed="${i === S.active}">${esc(h.char.name || 'New hero')}</button>`).join('')}</span>` : ''}</p></div>${!S.combat || myTurn(c) ? '<button class="primary" data-act="endTurn">End turn</button>' : ''}</div>
        ${turnBar(c)}
        <div class="vitals">
          <div title="${esc(p.acWhy.join(', '))}"><b>${p.ac}</b><span>AC</span></div>
          <button data-act="init"><b>${T.sign(p.initBonus)}</b><span>Init</span></button>
          <div><b>${p.speed} ft</b><span>Speed</span></div>
          <div><b>+${pb}</b><span>Prof</span></div>
          <div title="Passive Perception: 10 + Wisdom (Perception)"><b>${10 + skillBonus(c, p, 'perception')}</b><span>Passive</span></div>
        </div>
        ${(st => st.length ? `<p class="small">${st.map(x => `<span class="pill">${esc(x)}</span>`).join(' ')}</p>` : '')(E.content.emit('status', { hero: c }).flatMap(r => [].concat(r.value || [])).filter(x => typeof x === 'string'))}
        ${c.form ? `<p class="small"><span class="pill">Wild Shape form of ${esc(c.form.of)}</span> <button class="small" data-act="leaveForm">Leave the form</button></p>` : tracked(c, 'Wild Shape') ? `<p class="small"><button class="small" data-act="wildShape">Wild Shape (${left(tracked(c, 'Wild Shape'))} left)</button></p>` : ''}
        ${c.concentrating ? `<p class="small"><span class="pill">Concentrating: ${esc(c.concentrating)}</span>${(sp => sp && (spellDef(sp) || {}).damage && spellDef(sp).damage.length ? ' <button class="small" data-act="castAgain">Use again</button>' : '')((c.spells || []).find(x => x.name === c.concentrating))} <button class="small ghost" data-act="concEnd" aria-label="Stop concentrating on ${esc(c.concentrating)}">✕</button></p>` : ''}
        ${(c.spellFx || []).length ? `<p class="small">${c.spellFx.map(f => `<span class="pill" title="${f.until ? `until round ${f.until}` : ''}">✨ ${esc(f.name)}</span>`).join(' ')}</p>` : ''}
        ${(t => t ? `<p class="small"><b>Senses</b> ${esc(t)}</p>` : '')(senseList([c.senses].concat(p.senses || [])).join(', '))}
        ${p.acWhy.length ? `<p class="small muted">AC includes ${esc(p.acWhy.join(', '))}</p>` : ''}${defenses ? `<p class="small">${defenses}</p>` : ''}
        ${auAny.save || auAny.condImmune.length ? `<p class="small"><button class="chip ${c.auraOut ? '' : 'on'}" data-act="auraOut" aria-pressed="${!c.auraOut}" title="Auras reach 10 ft (30 ft from Paladin level 18). Tap when this hero is out of reach, and again when back.">${c.auraOut ? 'Out of reach of the party\'s auras' : `In reach of the party's auras${auAny.from ? ` (${esc(auAny.from)})` : ''}`}</button></p>` : ''}</section>
      ${!c.name && !c.className ? '<section class="card"><p>No hero yet. Make one on the Character page.</p><button class="primary" data-tab="sheet">Go to Character</button></section>' : ''}
      ${hpCard(c)}
      <section class="card"><div class="row"><h2>Attacks</h2><span class="row gap" style="margin:0">${(c.sidekick && c.sidekick.multi > p.attacks) ? `<span class="pill" title="Multiattack and Extra Attack don't stack">Multiattack: ${c.sidekick.multi}</span>` : p.attacks > 1 ? `<span class="pill">${p.attacks} per Attack action</span>` : ''}${caster ? '' : '<button class="ghost small" data-act="addSpell">Add spell</button>'}<button class="ghost small" data-act="edit">Edit</button></span></div>
        ${(c.weapons || []).map(attackRow).join('') || '<p class="muted">No weapons yet. Tap Edit to add one.</p>'}
      </section>
      ${caster ? `<section class="card"><div class="row"><h2>Spells</h2><span class="row gap" style="margin:0"><button class="ghost small" data-act="addSpell">Add spell</button>${(c.build || c.sidekick) && c.spellAbility ? '<button class="ghost small" data-act="pickSpells">Choose spells</button>' : ''}</span></div>
        <p class="small">Save DC <b>${8 + pb + p.mods[ab] + p.spellDC}</b> · Spell attack <b>${T.sign(pb + p.mods[ab])}</b></p>
        ${slots.map(([lv, s]) => `<div class="res"><b>Level ${lv} slots</b><div class="pips">${Array.from({ length: +s.max }, (_, i) => `<button class="pip ${i < (+s.max - (+s.used || 0)) ? 'on' : ''}" data-act="slot" data-lv="${lv}" data-i="${i}" aria-label="Level ${lv} slot ${i + 1}"></button>`).join('')}</div></div>`).join('')}
        ${(c.spells || []).map(sp => { const d = T.castDef(spellDef(sp), '', 0), lvl = d ? d.level : +sp.level || 0, sd = d ? T.spellDice(d, p.level, lvl) : { dice: sp.damage || '' }, a = abOf(c, p, sp);
          const how = sp.atWill && lvl ? ' · At will' : freeLeft(c, sp) > 0 ? ' · Free cast' : '';   // a granted spell: its own ability, its free or at-will casts
          return `<button class="attack" data-act="cast" data-id="${sp.id}"><b>${esc(sp.name)}</b><span>${lvl ? 'Level ' + lvl : 'Cantrip'}${how}${d && d.attack ? ` · ${T.sign(pb + p.mods[a] + (p.spellAtk || 0))} to hit` : d && d.save ? ` · ${ABN[d.save]} save${a !== ab ? ` DC ${8 + pb + p.mods[a] + p.spellDC}` : ''}` : ''}${sd.dice ? ` · ${esc(sd.dice)} ${esc(sd.type || '')}` : ''}${d && d.concentration ? ' · Concentration' : ''}</span></button>`; }).join('')}
      </section>` : ''}
      ${rows.length ? `<section class="card"><h2>Features and items</h2>${rows.map(r => actionRow(c, p, r)).join('')}</section>` : ''}
      <section class="card"><div class="row"><h2>Enemies</h2>${S.enemies.length && !S.combat ? '<button class="ghost small" data-act="foeInit">Roll initiative</button>' : ''}</div>
        <div class="row gap"><input id="foeName" list="monsterList" placeholder="SRD monster or any name" aria-label="Enemy name"><input id="foeCount" type="number" min="1" max="12" value="1" aria-label="How many" class="narrow"><button data-act="foeAdd">Add</button></div>
        <p class="muted small">Custom enemy? Type a name, then set HP and AC: <input id="foeHP" type="number" placeholder="HP" class="narrow" aria-label="Custom HP"> <input id="foeAC" type="number" placeholder="AC" class="narrow" aria-label="Custom AC"></p>
        <details><summary class="small muted">Break an object (a door, a chest, a rope)</summary><div class="row gap wrap small"><select id="objMat" aria-label="Material">${Object.entries(T.OBJECT_AC).map(([m, ac]) => `<option value="${esc(m)}" ${m === 'Wood, bone' ? 'selected' : ''}>${esc(m)} (AC ${ac})</option>`).join('')}</select>
          <select id="objSize" aria-label="Size">${Object.keys(T.OBJECT_HP).map(z => `<option ${/^Medium/.test(z) ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select><label><input type="checkbox" id="objTough"> Resilient</label><button data-act="objAdd">Add object</button></div>
          <p class="muted small">Its name is the one typed above. It takes no turn, and Poison and Psychic damage do nothing to it.</p></details>
      </section>
      ${S.enemies.filter(e => e !== foeTurn).map(e => enemyCard(e, !!S.combat)).join('')}
      ${S.enemies.some(e => e.hp <= 0 || e.out) ? '<button class="ghost wide" data-act="clearDown">Clear defeated, fled and surrendered</button>' : ''}
      <section class="card"><button class="wide" data-act="actions">Actions: Dodge, Hide, Help, Search…</button>${fxPills(c)}</section>
      <section class="card"><h2>Abilities <span class="muted small">tap: check · Save · ▲ Advantage</span></h2>
        <label class="small">Save against <select id="saveVs"><option value="">anything</option>${['charmed', 'frightened', 'poisoned', 'prone', 'spell', 'escape'].map(k => `<option value="${k}">${k}</option>`).join('')}</select></label><div class="abils">
        ${T.ABILS.map(a => `<div class="abil"><button data-act="check" data-a="${a}"><span>${ABN[a]}${adv(p, 'check_' + a).length ? ' ▲' : ''}</span><b>${T.sign(p.mods[a])}</b><small>${esc(p.scores[a])}</small></button>
          <button class="save ${p.saveProf.includes(a) ? 'prof' : ''}" data-act="save" data-a="${a}">Save ${T.sign(saveOf(c, p, a))}${adv(p, 'save_' + a).length ? ' ▲' : ''}</button></div>`).join('')}
      </div></section>
      <section class="card"><h2>Conditions</h2><div class="chips">
        ${T.CONDITIONS.map(k => `<button class="chip ${c.conditions && c.conditions[k] ? 'on' : ''}" data-act="cond" data-k="${k}" aria-pressed="${!!(c.conditions && c.conditions[k])}">${k}</button>`).join('')}
      </div>${condPills(c)}
      <details class="small"><summary class="muted">Add with a source, rounds or a save</summary><div class="row gap wrap">
        <select id="cfK" aria-label="Condition">${T.CONDITIONS.map(k => `<option>${k}</option>`).join('')}</select><input id="cfSrc" placeholder="From (Ghoul, Hold Person)" aria-label="Source">
        <input id="cfR" type="number" min="0" inputmode="numeric" class="narrow" placeholder="Rounds" aria-label="Rounds"><select id="cfA" aria-label="Save ends: ability"><option value="">No save</option>${T.ABILS.map(a => `<option value="${a}">${ABN[a]} save</option>`).join('')}</select>
        <input id="cfDc" type="number" min="1" inputmode="numeric" class="narrow" placeholder="DC" aria-label="Save DC"><button class="small" data-act="condAdd">Add</button></div>
        <p class="muted">A save is rolled at the end of your turn; rounds count down then too.</p></details><div class="row gap wrap"><span>Exhaustion</span><button class="small ghost" data-act="exh" data-d="-1" aria-label="Exhaustion down">−</button><b aria-live="polite">${+c.exhaustion || 0}</b><button class="small ghost" data-act="exh" data-d="1" aria-label="Exhaustion up">+</button>
        <span class="muted small">${+c.exhaustion ? `−${exh(c)} to d20 Tests, −${5 * c.exhaustion} ft Speed${+c.exhaustion >= 6 ? ', dead' : ''}` : '6 is death'}</span>${Object.entries(c.exhFrom || {}).map(([k, v]) => `<span class="pill">${v} from ${EXH_HELD[k]}<button class="small" data-act="exhFree" data-k="${k}" title="${k === 'suffocation' ? 'Breathing again removes all of it' : 'A rest can take it off once the full amount is eaten or drunk'}">${k === 'suffocation' ? 'Breathing again' : k === 'dehydration' ? 'Drank their fill' : 'Ate their fill'}</button></span>`).join('')}
        <button class="chip ${(c.hook || {}).heroic ? 'on' : ''}" data-act="heroic" aria-pressed="${!!(c.hook || {}).heroic}" title="Reroll any die you just rolled; the new roll stands. The app asks when a d20 fails against a known DC or AC, and when a damage, healing or Hit Die comes up low. It is never spent without asking.">Heroic Inspiration</button></div></section>
      <section class="card"><div class="row gap wrap"><button data-act="rest" data-kind="short">Short rest</button><button data-act="rest" data-kind="long">Long rest${+C().lrHours ? ` (${C().lrHours} h left)` : ''}</button><button class="ghost" data-act="restCut" title="A Long Rest is stopped by Initiative, a spell that isn't a cantrip, damage, or an hour of walking or other exertion">Long rest interrupted</button><button class="ghost" data-act="dawn" title="Items that recharge at dawn get their charges back">Dawn</button></div>
        <div class="row gap wrap small" style="margin:0"><span>Hit Dice</span>${hdPool(c).map(x => `<button class="small" data-act="hitDie" data-die="${x.die}" ${x.left && +c.hp >= 1 && +c.hp < HS.maxHp(c, p) ? '' : 'disabled'}>Spend d${x.die} <span class="muted">${x.left}/${x.max}</span></button>`).join('')}</div></section>
      <section class="card"><h2>Story</h2><textarea id="notes" rows="5" placeholder="Write what happens. The rolls are kept below." aria-label="Story notes">${esc(c.notes)}</textarea>
        <div class="row end"><button class="small" data-act="notesToJournal" title="Moves this text into the journal, on day ${S.journal.day}, and empties the box">Add to journal</button></div>
        <div class="row"><h3>Rolls</h3>${S.log.length ? '<button class="ghost small" data-act="clearLog">Clear</button>' : ''}</div>
        ${S.log.length ? `<ul class="log">${S.log.slice(0, 6).map(l => `<li>${l.text}</li>`).join('')}</ul>${S.log.length > 6 ? `<details><summary class="small muted">Older rolls (${S.log.length - 6})</summary><ul class="log">${S.log.slice(6).map(l => `<li>${l.text}</li>`).join('')}</ul></details>` : ''}` : '<p class="muted small">Rolls and damage show up here.</p>'}
      </section>`;
  }

  // ---------- Journal page: the story and every log line, by in-game day, exported as Markdown ----------
  let jShown = null;   // the day on screen
  const jF = { kind: '', q: '' };   // the journal's filter: a kind of line, and a search across every day
  const jDays = () => [...new Set([...S.journal.entries.map(e => e.day), S.journal.day])].sort((a, b) => a - b);
  function renderJournal() {
    const J = S.journal, ds = jDays(); if (!ds.includes(jShown)) jShown = J.day;
    const info = J.days[jShown] || {}, list = T.journalFilter(J.entries, { day: jShown, kind: jF.kind, q: jF.q });
    $('tab-journal').innerHTML = `
      <section class="card"><div class="row"><h2>Journal</h2><button class="small" data-act="jNextDay">Start day ${J.day + 1}</button></div>
        <label>Campaign <input id="jCampaign" value="${esc(J.name || '')}" placeholder="Name this campaign: it starts the names of the files you export"></label>
        <div class="row gap"><span>🕰️ <b>${T.clockText(J)}</b></span><button class="small" data-act="jHour" title="An hour passes">+1 hour</button><button class="small" data-act="jBackDay" title="Set the clock back one day, same hour. Journal entries, food and water and effects stay as they are"${J.day > 1 ? '' : ' disabled'}>Back a day</button></div>
        <div class="row gap"><label class="small">🍞 Food, days <input id="supFood" type="number" inputmode="numeric" min="0" class="narrow" value="${esc((S.supplies || {}).food ?? '')}"></label><label class="small">💧 Water, days <input id="supWater" type="number" inputmode="numeric" min="0" class="narrow" value="${esc((S.supplies || {}).water ?? '')}"></label><label class="small" title="How many eat and drink each day. Leave it empty for everyone in the party; set it lower when a familiar, a summon or a construct needs nothing.">Mouths <input id="supHeads" type="number" inputmode="numeric" min="0" class="narrow" placeholder="${mouthsAuto()}" value="${esc((S.supplies || {}).heads ?? '')}"></label></div>
        <p class="small muted">Counted for one person: each new day uses ${S.roster.length} of each for your party of ${S.roster.length}. Leave a box empty to not track it.</p>
        <div class="grid2"><label>Day <select id="jDay">${ds.slice().reverse().map(d => `<option value="${d}"${d === jShown ? ' selected' : ''}>Day ${d}${(J.days[d] || {}).title ? ': ' + esc(J.days[d].title) : ''}${d === J.day ? ' (today)' : ''}</option>`).join('')}</select></label>
          <label>Title <input id="jTitle" value="${esc(info.title || '')}" placeholder="Give this day a title"></label></div></section>
      <section class="card"><div class="row gap"><input id="jQ" type="search" placeholder="Search every day" aria-label="Search the journal" value="${esc(jF.q)}"></div>
        <div class="chips">${[['', 'All'], ['story', 'Story'], ['solo', '🔮 Solo'], ['rolls', 'Rolls']].map(([k, l]) => `<button class="chip${k === jF.kind ? ' on' : ''}" data-act="jKind" data-k="${k}" aria-pressed="${k === jF.kind}">${l}</button>`).join('')}</div>
        ${jF.q.trim() ? `<p class="small muted">${list.length} line${list.length === 1 ? '' : 's'} on any day.</p>` : ''}
        <ul class="log">${list.map(([e, i]) => `<li class="row"><span${e.kind === 'story' ? '' : ' class="muted"'}>${jF.q.trim() ? `<b>Day ${e.day}</b> ` : ''}${e.kind === 'story' ? esc(e.text).replace(/\n/g, '<br>') : e.text}</span><button class="ghost small" data-act="jDel" data-i="${i}" aria-label="Delete this line">✕</button></li>`).join('') || `<li class="muted small">${jF.q.trim() || jF.kind ? 'Nothing matches.' : 'Nothing on this day yet. Rolls land here as you play.'}</li>`}</ul>
        <label>Add a story line <textarea id="jStory" rows="3" placeholder="What happened?"></textarea></label>
        <div class="row end"><button data-act="jAddStory">Add</button></div></section>
      <section class="card row gap wrap"><button class="primary" data-act="jExport">Export day ${jShown} (Markdown)</button><button data-act="jExport" data-all="1">Export whole journal</button></section>`;
  }
  function jExport(all) {
    const md = T.journalMarkdown(S.journal, all ? null : [jShown], S.roster.filter(x => !x.char.sidekick).map(x => x.char.name));
    const title = (S.journal.days[jShown] || {}).title, name = (S.journal.name ? S.journal.name + ' - ' : '') + (all ? 'Journal' : `Day ${jShown}${title ? ' - ' + title : ''}`);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' })); a.download = name.replace(/[\\/:*?"<>|]/g, '_') + '.md'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- attack and spell flow (dialog) ----------
  let A = null; // { w | sp, targetId, adv, outcome, picks, dmgDone, ... }
  const targetNow = () => S.enemies.find(e => e.id == A.targetId);
  // a spent smite is gone; a rider whose dice count once however many of its effects are picked (Brutal Strike at 17: diceOnce) adds them with the first
  const picksNow = () => { const seen = new Set(); return A.picks.map(x => { const r = HERO().riders.find(y => y.id === x.id); if (!r) return null; const o = { id: x.id, name: r.name, ...r.options[x.i] };
    if (r.diceOnce && seen.has(r.id)) delete o.dice; seen.add(r.id); return o; }).filter(Boolean); };
  // How a weapon is held, for the engine (Versatile: the larger die in two hands, which a Shield rules out).
  window.Equip = { hands: (d, w) => ({ both: !!w.twoHands && !d.shield }) };
  const propsOf = wp => ((wp || {}).info || {}).props || [];
  // Does this weapon use up ammunition? Not a magic one whose pack entry says weapon.noAmmo (an Energy Bow makes its own).
  const usesAmmo = wp => propsOf(wp).includes('A') && !((Object.values(E.ITEMS || {}).find(d => d.name === wp.item) || {}).weapon || {}).noAmmo;
  // A weapon attack leaves the hand: one piece of ammunition gone (counted when the inventory has a line for it), and a Loading weapon has fired for this action.
  function shoot() {
    const c = C(), wp = A.w && wpOf(c, P(c), A.w); if (!wp || A.shot) return; A.shot = true;
    if (S.combat && propsOf(wp).includes('LD')) { const t = turnOf(c); (t.ld = t.ld || {})[A.w.name] = +t.action || 0; }
    const am = usesAmmo(wp) && T.ammoFor(wp.info.name || A.w.name, c.inventory);
    if (am && am.item && +am.item.qty > 0) { am.item.qty = +am.item.qty - 1; if (S.combat) (c.ammoUsed = c.ammoUsed || {})[am.item.id] = (c.ammoUsed[am.item.id] || 0) + 1; }
  }
  function openAttack(w) {
    const c = C(), snap = ecSnap(c), p = P(c), wp = wpOf(c, p, w), t0 = S.combat && turnOf(c);
    const am = usesAmmo(wp) && T.ammoFor(wp.info.name || w.name, c.inventory);
    if (am && am.item && !(+am.item.qty > 0)) return toast(`<b>${esc(c.name || 'Hero')}</b> has no ${esc(am.kind)} left for the ${esc(w.name)}. Add some to the inventory, or remove the empty line to stop counting.`);
    if (t0 && myTurn(c) && +t0.attacks > 0 && propsOf(wp).includes('LD') && (t0.ld || {})[w.name] === (+t0.action || 0)) return toast(`<b>${esc(w.name)}</b> has the Loading property: one shot for each action, Bonus Action or Reaction, however many attacks you have.`);
    const b0 = t0 && +t0.bonus;
    if (!payTurn(c, 'attack', `attack with ${w.name}`, { light: isLight(w) })) return;
    const offhand = !!t0 && !b0 && +t0.bonus === 1;   // paid with the Bonus Action: the Light weapon's extra attack
    const targetId = (S.enemies.find(e => e.hp > 0) || {}).id || '';
    // the engine's own Advantage (Vex, Steady Aim, Reckless Attack, Grappler) on top of the profile's
    const m = wp ? HS.attackMods(c, p, env(), { wp, target: S.enemies.find(e => e.id == targetId) }) : { adv: [] };
    const why = wp ? [...new Set(adv(p, 'attack_' + wp.ability, 'attack_any').concat(m.adv, foeFxOn(S.enemies.find(e => e.id == targetId), 'attackersAdv')))] : [];   // Faerie Fire on the target
    A = { w, offhand, targetId, adv: why.length ? 'adv' : 'normal', why, outcome: null, picks: [], dmgDone: false, ec: snap };
    heroCond(); renderAttack(); $('dlg').showModal();
  }
  function openCast(sp) {
    const c = C(), def = spellDef(sp), lvl = def ? def.level : +sp.level || 0, snap = ecSnap(c);
    const noCast = P(c).armorUntrained; if (noCast) return toast(`<b>${esc(c.name || 'Hero')}</b> can't cast spells in ${noCast} armor without training in it. Take it off on the Character page.`);
    const bc = def && castKind(def) === 'action' && P(c).list.some(e => !e.item && [].concat(e.def.bonusCast || []).some(x => sameName(x, def.name)));
    if (!payTurn(c, bc ? 'bonus' : castKind(def), `cast ${sp.name}`)) return;
    const slots = lvl ? Object.entries(c.spellSlots || {}).filter(([n, s]) => +n >= lvl && s.max - s.used > 0).map(([n]) => +n) : [];
    const why = adv(P(c), 'attack_spell').concat(foeFxOn(S.enemies.find(e => e.hp > 0 && e.id == ((S.enemies.find(x => x.hp > 0) || {}).id)), 'attackersAdv'));
    const fr = freeLeft(c, sp) > 0, cs = T.choiceOf(def);   // a granted spell: its free cast (no slot) is offered first; an at-will one never asks
    A = { sp, def, raw: def, choice: cs ? cs.options[0] : '', lvl, slots, slot: fr || sp.atWill ? 0 : slots[0] || 0, free: fr && !sp.atWill, ally: S.active, hit: 1, targetId: (S.enemies.find(e => e.hp > 0) || {}).id || '', adv: why.length ? 'adv' : 'normal', why, outcome: null, picks: [], dmgDone: false, ec: snap };
    heroCond(); renderAttack(); $('dlg').showModal();
  }
  // Conditions on both sides (Prone, Poisoned, Restrained, Blinded, Invisible, Paralyzed...): the rules engine's attack modifiers.
  const looks = (x, senses) => ({ name: x.name, conditions: x.conditions || {}, effects: x.effects || [], senses: [].concat(x.senses || [], senses || []).join(', ') });
  // within5 matters only against a Prone, Paralyzed or Unconscious target: melee is taken as within 5 ft and ranged as not, until you say otherwise (a reach weapon, a bow at arm's length).
  const condMods = (att, tgt, ranged, o = {}) => E.rules.d20Modifiers('attack', att, Object.assign({ target: tgt, ranged }, o, { within5: o.within5 == null ? !ranged : o.within5 }));
  const near5Matters = x => !!x && ['prone', 'paralyzed', 'unconscious'].some(k => (x.conditions || {})[k]);
  const SIGHT = { blind: { dis: "can't see the target" }, unseen: { adv: "the target can't see the attacker", unseenAttacker: true }, both: { dis: "can't see the target", adv: "the target can't see the attacker", unseenAttacker: true } };
  const sightSel = (id, v) => `<label>Sight <select id="${id}">${[['', 'They see each other'], ['blind', 'Attacker can\'t see the target'], ['unseen', 'Target can\'t see the attacker'], ['both', 'Neither sees the other']].map(([k, l]) => `<option value="${k}" ${(v || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const near5Box = (id, v, ranged) => `<label class="small"><input type="checkbox" id="${id}" ${(v == null ? !ranged : v) ? 'checked' : ''}> Attacking from within 5 ft</label>`;
  const coverSel = (id, v, what) => `<label>${what} <select id="${id}">${[['', 'None'], ['half', 'Half (+2)'], ['three-quarters', 'Three-quarters (+5)'], ['total', 'Total']].map(([k, l]) => `<option value="${k}" ${(v || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const COVER = { half: 2, 'three-quarters': 5 };
  const rangedNow = () => (A.sp ? !!(A.def && A.def.attack && A.def.attack !== 'melee') : T.weaponKind(A.w) === 'ranged');
  // The hero's attack on the target now: its features' Advantage (A.why) with the conditions; a hit within 5 ft of a Paralyzed foe is a crit.
  // Underwater combat (SRD 5.2.1): a melee weapon attack has Disadvantage without a Swim Speed unless it deals Piercing damage; a ranged
  // weapon attack has Disadvantage, and misses beyond normal range. Everything underwater has Resistance to Fire damage (env, foeDef).
  const swims = (speed, senses) => /swim/i.test(`${typeof speed === 'object' ? Object.keys(speed || {}).filter(k => +speed[k] > 0) : speed} ${[].concat(senses || []).join(' ')}`);
  const wetWeapon = (ranged, swimmer, type) => (!S.water ? '' : ranged ? 'a ranged weapon underwater' : !swimmer && !/pierc/i.test(type || '') ? 'underwater without a Swim Speed (not a Piercing weapon)' : '');
  function heroCond() {
    const c = C(), t = targetNow(), hw = A.w && wpOf(c, P(c), A.w), hv = hw && hw.heavy && P(c).scores[hw.ranged ? 'dex' : 'str'] < 13;
    const wet = hw && wetWeapon(hw.ranged, swims(c.speed, P(c).senses), hw.dmgType), bad = [hv && `Heavy weapon under ${hw.ranged ? 'Dexterity' : 'Strength'} 13`, wet].filter(Boolean).join('; ');
    const m = A.cond = condMods(heroLooks(c), t ? looks(t, (monOf(t) || {}).senses) : null, rangedNow(), Object.assign({ dis: bad || undefined, cover: A.cover, longRange: A.longRange, hostileNearby: A.near, within5: A.w5, ability: A.w ? (wpOf(c, P(c), A.w) || A.w).ability : abOf(c, P(c), A.sp) }, SIGHT[A.sight])), adv = A.why.length || m.adv.length;
    if (S.water && hw && hw.ranged && A.longRange) m.autoFail = 'Underwater, a ranged weapon attack beyond normal range misses';
    A.adv = adv && !m.dis.length ? 'adv' : m.dis.length && !adv ? 'dis' : 'normal';
  }
  // A granted spell's free casts left (row.free {res, used, cost, share}): the feature's or feat's uses it spends (cost each), else once per
  // Long Rest, shared by the rows with the same share label. row.needSlot: your slots only.
  const freeLeft = (c, sp) => { const f = !sp.needSlot && sp.free; if (!f) return 0;
    if (f.res) { const t = tracked(c, f.res.replace(/^Feat: /, '')); return t ? Math.floor(left(t) / (+f.cost || 1)) : 0; }
    return 1 - Math.max(...(c.spells || []).filter(x => x === sp || (f.share && x.free && x.free.share === f.share)).map(x => +x.free.used || 0)); };
  const freeLabel = (c, sp) => sp.free.res ? `Free cast (${sp.free.res.replace(/^Feat: /, '')}: ${freeLeft(c, sp)} left${+sp.free.cost > 1 ? `, ${sp.free.cost} uses each` : ''})` : `Free cast (once per Long Rest${sp.free.share ? `, one of ${sp.free.share}` : ''})`;
  // What the open dialog attacks with: its name, attack bonus, damage dice and (for a spell) how it resolves.
  function atkNow() {
    const c = C(), p = P(c), t = targetNow(), m = t && t.key && MONSTERS[t.key];
    if (A.sp) {
      const ab = abOf(c, p, A.sp), d = A.def;
      const sd = d ? T.spellDice(d, p.level, (A.slot || A.lvl) + (A.high ? 1 : 0)) : { dice: (String(A.sp.damage || '').match(/[\dd+\-\s]+/i) || [''])[0].trim(), type: '', hits: 1 };
      if (d && d.heal && d.heal.addMod && p.mods[ab]) sd.dice += T.sign(p.mods[ab]);
      const kind = smite(d) || (d && d.onHit) || (!sd.dice && !(d && (d.attack || d.save))) ? 'util' : !d ? 'auto' : d.heal ? 'heal' : d.attack ? 'attack' : d.save ? 'save' : 'auto';
      // what features add to a spell's damage (the engine's dmgBonus effects for cantrips or spells), then the extras you picked
      // (scoped by the engine: a class's cantrips, a school, a damage type, named spells; slotOnly: only when cast with a slot)
      const slotOnly = new Set(p.of('dmgBonus').filter(x => x.slotOnly && !(A.slot > 0)).map(x => x.src));
      const plus = kind === 'heal' || !sd.dice || A.sp.feature ? 0 : F.spellDamageParts(p, { spell: d || A.sp, level: d ? d.level : +A.sp.level || 0 }).filter(x => !slotOnly.has(x.src)).reduce((n, x) => n + x.amount, 0);
      // a spell with two damage types (Flame Strike, Ice Storm) rolls each part with its type; a higher slot adds to the part with the same die
      const slot = (A.slot || A.lvl) + (A.high ? 1 : 0), die = x => (/d(\d+)/.exec(x || '') || [])[1];
      const each = d && !d.heal && (d.damage || []).length > 1 ? d.damage.map(x => Object.assign(T.spellDice(Object.assign({}, d, { damage: [x], upcast: d.upcast && die(d.upcast.dice) === die(x.dice) ? d.upcast : undefined }), p.level, slot), { type: x.type })) : [sd];
      const tm = x => (A.transmute && hasMeta('Transmuted Spell') && TRANSMUTE.includes(cap(x)) ? A.transmute : A.dtype && x ? A.dtype : x);   // Transmuted Spell
      const parts = sd.dice ? each.map((x, i) => ({ label: each.length > 1 ? `${A.sp.name} (${tm(x.type)})` : A.sp.name, dice: x.dice + (plus && !i ? T.sign(plus) : ''), type: tm(x.type) })) : [];
      if (A.over && kind !== 'heal') parts.forEach(x => { x.dice = String(F.diceMax(x.dice)); });   // Overchannel: the spell's damage dice at their maximum
      if (kind !== 'heal') picksNow().forEach(x => { if (x.dice) parts.push({ label: x.name, dice: T.resolveDice(x.dice, c), type: typeOf(x, sd.type) }); });
      // Supreme Healing: healing dice of a spell or Channel Divinity use their maximum. Disciple of Life: a slot spell heals 2 + slot level more.
      if (kind === 'heal' && p.of('maxHealing').some(f => !f.atZero || +((S.roster[A.ally] || HERO()).char.hp) === 0) && (!A.sp.feature || /^Channel Divinity/.test(A.sp.name))) parts.forEach(x => { x.dice = String(F.diceMax(x.dice)); });
      if (kind === 'heal' && p.hooks.discipleOfLife && A.slot > 0 && !A.sp.feature) parts.push({ label: 'Disciple of Life', dice: String(2 + A.slot + (A.high ? 1 : 0)), type: '' });
      return { name: A.sp.name, bonus: A.atk != null ? +A.atk : p.pb + p.mods[ab] + (p.spellAtk || 0), dc: A.dc || 8 + p.pb + p.mods[ab] + p.spellDC, parts, type: tm(sd.type), crit: 20, kind, hits: sd.hits, m };
    }
    const wp = wpOf(c, p, A.w);
    // extra damage against one kind of creature (Dragon Slayer) only counts against that kind
    const fits = wp && { ...wp, extraDamage: wp.extraDamage.filter(x => !x.vs || (m && x.vs.some(v => String(m.type).toLowerCase().includes(v)))) };
    // the Light weapon's extra attack adds no positive ability modifier to damage, unless Two-Weapon Fighting (fx twf)
    const noMod = fits && A.offhand && !p.of('twf').length && p.mods[wp.ability] > 0 ? p.mods[wp.ability] : 0;
    if (noMod) { fits.dmgBonus -= noMod; fits.dmgWhy = wp.dmgWhy.concat(`extra Light weapon attack: no ${wp.ability.toUpperCase()} modifier`); }
    const wd = (/d(\d+)/.exec(String((wp || A.w).dmgDice || '1d4')) || [])[1] || 4, pk = picksNow().map(x => x.dice && /WDIE/.test(x.dice) ? Object.assign({}, x, { dice: x.dice.replace(/(\d*)WDIE/g, (_, n) => `${n || 1}d${wd}`) }) : x);   // WDIE: one more of the weapon's own die (Rage of the Giants)
    const mt = A.dtype || (wp || A.w).dmgType || '', parts = T.cunning(T.damageParts(c, A.w, pk, fits), pk).map((x, i) => Object.assign(x, { type: x.type || (i ? typeOf(x, mt) : mt) }));
    if (m && /fiend|undead/i.test(m.type) && picksNow().some(x => slotOf(x))) parts.push({ label: 'Divine Smite (Fiend or Undead)', dice: '1d8', type: 'radiant' });
    return { name: A.w.name, bonus: toHit(c, A.w, wp, p), parts, type: (wp || A.w).dmgType || '', crit: /unarmed/i.test(A.w.name) ? p.critUnarmed : p.critRange, kind: 'attack', hits: 1, why: wp ? wp.why.concat(fits.dmgWhy) : [], m };
  }
  // A rider's damage type: its own, or the one its label names ("+1d6 Force damage"), or the weapon's.
  const TRANSMUTE = ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison', 'Thunder'], cap = t => String(t || '').replace(/^./, x => x.toUpperCase());
  const typeOf = (x, fb) => { const t = x.type || (x.name === 'Divine Smite' && 'radiant') || DTYPES.filter(d => new RegExp(`\\b${d}\\b`, 'i').test(`${x.label || ''} ${x.name || ''}`)); return typeof t === 'string' ? t : t.length === 1 ? t[0] : fb; };
  // ---------- Metamagic in the cast dialog ----------
  // The options you learned (Metamagic, a feat's Metamagic Adept), each with its cost. Empowered and Seeking come later in the cast (damage, a miss).
  const LATE_META = ['Empowered Spell', 'Seeking Spell'];
  const metaOpts = c => { const p = P(c); return p.list.filter(e => !e.item && (e.def.metamagic || e.def.metaOptions)).flatMap(e => e.def.metamagic ? optionsOf(c, e.def, p) : (e.def.options || []).filter(o => [].concat(e.def.metaOptions).includes(o.name) && o.cost)).filter((o, i, a) => a.findIndex(x => x.name === o.name) === i); };   // metaOptions: [option names] a feature offers in the cast dialog as Metamagic (Time in a Bottle)
  // Sorcery Incarnate: two options on one spell while Innate Sorcery is on
  const metaMax = c => (P(c).has('Sorcery Incarnate') && isOn(c, 'Innate Sorcery') ? 2 : 1);
  // Pay for Metamagic options: Arcane Apotheosis makes one a turn free while Innate Sorcery is on. Returns what was used, or null when the points ran out.
  function metaPay(c, names) {
    const os = metaOpts(c), free = P(c).has('Arcane Apotheosis') && isOn(c, 'Innate Sorcery') && c.apoAt !== (S.combat ? turnKey() : S.round), out = [];
    let freeLeft = free;
    for (const n of names) { const o = os.find(x => x.name === n); if (!o) continue; const t = tracked(c, o.cost.res);
      if (freeLeft) { freeLeft = false; c.apoAt = S.combat ? turnKey() : S.round; out.push(`${n} (free: Arcane Apotheosis)`); continue; }
      if (!t || left(t) < o.cost.n) { toast(`<b>${esc(n)}</b>: not enough ${esc(o.cost.res === 'Font of Magic' ? 'Sorcery Points' : o.cost.res)}.`); continue; }
      t.used = (+t.used || 0) + o.cost.n; out.push(`${n} (${o.cost.n} ${o.cost.res === 'Font of Magic' ? 'SP' : o.cost.res})`); }
    return out;
  }
  const hasMeta = n => (A.meta || []).includes(n);
  const META_NOTE = { 'Careful Spell': 'the creatures you chose (up to your CHA modifier) succeed on its save and take no damage if it deals half on a success',
    'Distant Spell': 'its range is doubled (Touch becomes 30 ft)', 'Subtle Spell': 'no Verbal, Somatic or Material components (no cost or consumed ones)' };
  const metaNotes = () => (A.meta || []).filter(n => META_NOTE[n]).map(n => ` ${n}: ${META_NOTE[n]}.`).join('');
  // A spell's slot is spent the moment you commit to casting it.
  function pay() {
    if (!A.sp || A.paid) return; A.paid = true;
    const mm = A.meta && A.meta.length ? metaPay(C(), A.meta) : [];
    if (A.over) { const c = C(), k = +c.overUses || 0; c.overUses = k + 1;   // Overchannel: 2d12 Necrotic per slot level from the second use, +1d12 each time after; it ignores Resistance and Immunity
      if (k) { const dice = `${(k + 1) * A.slot}d12`, r = auto() ? T.roll(dice).total : askDice(`Overchannel: roll ${dice} Necrotic damage to yourself.`) || 0; T.applyDamage(c, r); log(`<b>Overchannel</b>: ${esc(c.name || 'You')} take${c.name ? 's' : ''} <b>${r}</b> Necrotic damage (${dice}, no Resistance) → ${c.hp}/${c.maxHp} HP.`); if (r) concentrationSave(c, r); }
      else log('<b>Overchannel</b>: maximum damage (the first use since your Long Rest costs nothing).'); }
    if (/V/.test((A.def || {}).components || '') && !hasMeta('Subtle Spell')) unhide(C(), 'a spell with a Verbal component');
    C().lastSlot = A.slot ? A.slot + (A.high ? 1 : 0) : 0;
    if (A.slot) { C().spellSlots[A.slot].used++; if (S.combat) C().slotTurn = turnKey(); }
    else if (A.free) { const f = A.sp.free, t = f.res && tracked(C(), f.res.replace(/^Feat: /, '')); if (t) t.used = (+t.used || 0) + (+f.cost || 1); else f.used = 1; }
    if (A.high) { const t = tracked(C(), A.high); if (t) t.used = (+t.used || 0) + 1; }
    // noConcSpells: [names], or { names, summon: true (a spell that brings a creature), whenOn: a switch the cast spends (Ghost Summoner) }
    const ncOk = q => !!q && (Array.isArray(q) || typeof q === 'string' ? [].concat(q).some(x => sameName(x, A.sp.name)) : (!q.names || [].concat(q.names).some(x => sameName(x, A.sp.name))) && (!q.summon || !!(E.SUMMONS || {})[A.sp.name]) && (!q.whenOn || isOn(C(), q.whenOn)));
    const ncE = A.def && A.def.concentration ? P(C()).list.find(e => !e.item && ncOk(e.def.noConcSpells)) : null, nc = !!ncE;
    if (nc) { log(`<b>${esc(A.sp.name)}</b>: no Concentration (${esc(ncE.name)}).`); const w = ncE.def.noConcSpells.whenOn; if (w) C().fxOn = (C().fxOn || []).filter(x => x !== w); }
    if (A.def && A.def.concentration && !nc) { endConcentration(C(), `casting ${A.sp.name}`); C().concentrating = A.sp.name; C().concUntil = durRounds(A.def) ? S.round + durRounds(A.def) * (hasMeta('Extended Spell') ? 2 : 1) : 0; C().concSlot = A.slot || A.lvl; C().concChoice = A.choice || '';
      C().concAdv = hasMeta('Extended Spell') ? A.sp.name : ''; }   // Extended Spell: Advantage on the Concentration saves for it
    log(`Casts <b>${esc(A.sp.name)}</b>${A.choice ? ` (${esc(ABN[A.choice] || A.choice)})` : ''}${A.slot ? ` with a level ${A.slot} slot` : A.ritual ? ' as a ritual (10 minutes longer, no slot)' : A.free ? ' (free cast)' : A.sp.atWill && A.lvl ? ' (at will)' : ''}${A.high ? ` (${esc(A.high)}: one level higher)` : ''}${A.def && A.def.concentration ? ' (Concentration)' : ''}.${mm.length ? ` Metamagic: ${esc(mm.join(', '))}.${metaNotes()}` : ''}`);
    // packs' rules that answer a cast ("when you cast a spell with a slot..."); a feature's own roll is not a spell
    if (!A.sp.feature) { const d = A.def || A.raw || {}, xs = HS.onCast(C(), P(C()), env(), { name: A.sp.name, level: +d.level || 0, slot: A.slot ? A.slot + (A.high ? 1 : 0) : 0, spent: A.slot || 0, school: d.school || '', cls: A.sp.cls || '', classes: d.classes || [] }); if (xs.length) log(esc(xs.join('; '))); }
  }
  function renderAttack() {
    if (A.sp) A.def = T.castDef(A.raw = A.raw || A.def,   // a feature's or an item's dialog brings its def without raw
      A.choice, (A.slot || A.lvl) + (A.high ? 1 : 0), P(C()).mods[abOf(C(), P(C()), A.sp)]);   // the option picked, this slot's values
    if (A.sp && A.def && !A.sp.feature && A.def.level === 0 && P(C()).has('Potent Cantrip') && (A.def.damage || []).length) A.def = Object.assign({}, A.def, { saveHalf: true, potent: true });   // Potent Cantrip: half on a save or a miss
    const c = C(), n = atkNow(), target = targetNow(), d = A.def, cs = T.choiceOf(A.raw);
    const live = S.enemies.filter(e => e.hp > 0), ef = d && d.effect, up = (d ? Math.max(0, (A.slot || A.lvl) - (d.level || 0)) : 0) + (hasMeta('Twinned Spell') ? 1 : 0);   // Twinned Spell: one more target, as one level higher
    // several targets: an area, or a spell with more than one (Hold Person upcast, Bane, Bless)
    const maxT = !d ? 1 : d.area || (ef && ef.who === 'foes' && !ef.targets) ? 99 : (d.targets || (ef && ef.targets) || 1) + (d.upcastTargets || (ef && ef.upcastTargets) || 0) * up;
    const multi = !!d && live.length > 1 && maxT > 1 && (n.kind === 'save' || (n.kind === 'util' && ef && ef.who === 'foes'));
    if (multi && !A.multi) A.multi = target ? [target.id] : []; if (!multi && !A.outcome) A.multi = null; A.msaves = A.msaves || {};
    let h = `<h2>${esc(n.name)}</h2>`;
    if (A.sp && d && !A.sp.feature) h += `<p class="small muted">${esc(d.castTimeText || '')} · ${esc(d.range || '')} · ${esc(d.duration || '')}${d.concentration ? ' · Concentration' : ''}</p>`;
    else if (A.sp && d && d.damage.length) h += `<p class="small muted">${esc(d.damage.map(x => `${x.dice} ${x.type}`).join(' + '))}</p>`;
    if (n.kind === 'heal') h += `<label>Who is healed <select id="castAlly">${S.roster.map((x, i) => `<option value="${i}" ${i == A.ally ? 'selected' : ''}>${esc(x.char.name || 'Hero')} (${esc(x.char.hp)}/${esc(x.char.maxHp)} HP)</option>`).join('')}</select></label>`;
    else if (multi && !A.outcome) h += `<fieldset><legend>Targets${maxT < 99 ? ` (up to ${maxT})` : ''}</legend><div class="chips">${live.map(e => `<button class="chip ${A.multi.includes(e.id) ? 'on' : ''}" data-act="castTo" data-id="${e.id}" data-max="${maxT}">${esc(e.name)} (${e.hp} HP)</button>`).join('')}</div></fieldset>`;
    else if (n.kind === 'util' && ef && ef.who === 'allies' && S.roster.length > 1 && !A.paid) { const mx = (ef.targets || 1) + (ef.upcastTargets || 0) * up; A.fxTo = A.fxTo || [S.active];
      h += `<fieldset><legend>Who gets it (up to ${mx})</legend><div class="chips">${S.roster.map((x, i) => `<button class="chip ${A.fxTo.includes(i) ? 'on' : ''}" data-act="fxTo" data-i="${i}" data-max="${mx}">${esc(x.char.name || 'Hero')}</button>`).join('')}</div></fieldset>`; }
    else if (n.kind !== 'util' || (ef && ef.who === 'foes' && !A.paid && live.length)) h += `<label>Target <select id="atkTarget">${live.map(e => `<option value="${e.id}" ${e.id == A.targetId ? 'selected' : ''}>${esc(e.name)} (AC ${esc(e.ac)}, ${e.hp} HP)</option>`).join('')}<option value="" ${!target ? 'selected' : ''}>No target</option></select></label>`;
    if (cs && !A.paid) h += `<label>${esc(cs.key)} <select id="castChoice">${cs.options.map(o => `<option value="${esc(o)}" ${o === A.choice ? 'selected' : ''}>${esc(ABN[o] || o)}</option>`).join('')}</select></label>`;
    if (A.sp && A.lvl && !A.paid && A.sp.atWill) h += '<p class="small">At will: no slot.</p>';
    else if (A.sp && A.lvl && !A.paid) h += `<label>Spell slot <select id="castSlot">${A.slots.map(l => `<option value="${l}" ${l === A.slot ? 'selected' : ''}>Level ${l} (${c.spellSlots[l].max - c.spellSlots[l].used} left)</option>`).join('')}${freeLeft(c, A.sp) > 0 ? `<option value="free" ${A.free ? 'selected' : ''}>${esc(freeLabel(c, A.sp))}</option>` : ''}${(A.def || {}).ritual && !S.combat ? `<option value="ritual" ${A.ritual ? 'selected' : ''}>Ritual: 10 minutes longer, no slot</option>` : ''}<option value="0" ${!A.slot && !A.free && !A.ritual ? 'selected' : ''}>${A.slots.length ? 'No slot: your ruling (an item, homebrew)' : 'No slots left: cast without one (your ruling)'}</option></select></label>`;
    if (A.sp && !A.paid && (A.def || {}).components) h += `<p class="small muted">Components: ${esc(A.def.components)}${/V/.test(A.def.components) ? '. Verbal: not while silenced or gagged' : ''}${/M/.test(A.def.components) ? '. Material: a focus or component pouch in a free hand, unless it lists a cost' : ''}.</p>`;
    if (A.sp && A.slot && !A.paid && slotBlocked(c)) { h += `<p class="instr">You have already spent a spell slot on this turn${myTurn(c) ? '' : ` (${esc((fighters().find(f => f.k === S.combat.cur) || {}).name || 'this creature')}'s)`}. The rules allow one spell slot per turn, a Reaction spell included. Without a slot is fine: a cantrip, a scroll or wand, a feat's or species' free casting.</p>`;
      if (!A.force) { $('dlgBody').innerHTML = h + '<div class="row end gap"><button class="ghost danger small" data-act="slotForce">Cast anyway (your ruling)</button><button class="ghost" data-act="close">Cancel</button></div>'; return; } }
    // slotBoost: true on a feature with uses (a pack's): spend a use and the spell's slot counts one level higher
    const sb = (P(c).list.find(e => e.def && e.def.slotBoost && (e.def.slotBoost === true || (d && fitsCast(e.def.slotBoost, d)))) || {}).name, oc = sb && tracked(c, sb);   // slotBoost: { school }: only for those spells
    if (A.sp && A.slot && !A.paid && oc && left(oc) > 0) h += `<label class="small"><input type="checkbox" id="castHigh" data-res="${esc(sb)}" ${A.high ? 'checked' : ''}> ${esc(sb)}: the slot counts as level ${A.slot + 1} (1 use)</label>`;
    // castAs: { n, list/spellClass, minLevel, maxLevel }: the spell takes the place of n attacks of the Attack action (War Magic)
    if (A.sp && !A.sp.feature && !A.paid && S.combat && A.ec && d && castKind(d) === 'action') P(c).list.filter(e => !e.item && e.def.castAs && fitsCast(e.def.castAs, d)).forEach(e =>
      { const k = e.def.castAs, n = +k.n || 1; h += `<label class="small"><input type="checkbox" id="castAs" data-n="${n}" ${k.bonus ? 'data-bonus="1"' : ''} ${k.cost ? `data-res="${esc(k.cost.res)}" data-k="${+k.cost.n || 1}"` : ''} ${A.asAtk ? 'checked' : ''}> ${esc(e.name)}: in place of ${k.bonus ? `${n} ${esc(k.what || 'strikes')} (a Bonus Action${k.cost ? `, ${+k.cost.n || 1} ${esc(k.cost.res)}` : ''})` : `${n} attack${n > 1 ? 's' : ''} of the Attack action`}</label>`; });
    { const sw = swapsFor(c, d); if (sw.length && !A.dmgDone) h += `<label>Damage type <select id="dmgSwap"><option value="">As it is</option>${sw.map(t => `<option ${t === A.dtype ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`; }
    if (A.sp && !A.sp.feature && !A.paid) { const mo = metaOpts(c).filter(o => !LATE_META.includes(o.name) && (o.name !== 'Twinned Spell' || (d && (d.upcastTargets || (ef && ef.upcastTargets)))) && (o.name !== 'Transmuted Spell' || n.parts.some(x => TRANSMUTE.includes(cap(x.type)))) && (o.name !== 'Heightened Spell' || (d && d.save)));
      if (mo.length) h += `<fieldset><legend>Metamagic${metaMax(c) > 1 ? ' (up to 2: Sorcery Incarnate)' : ''}</legend><div class="chips">${mo.map(o => `<button class="chip ${hasMeta(o.name) ? 'on' : ''}" data-act="meta" data-n="${esc(o.name)}" title="${esc(o.text)}">${esc(o.name.replace(/ Spell$/, ''))} (${o.cost.n})</button>`).join('')}</div>
        ${hasMeta('Transmuted Spell') ? `<label>Damage type <select id="mmType">${TRANSMUTE.map(t => `<option ${t === A.transmute ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}</fieldset>`; }
    if (A.sp && !A.sp.feature && !A.paid && P(c).has('Overchannel') && A.slot >= 1 && A.slot <= 5 && d && (d.classes || []).includes('Wizard') && (d.damage || []).length)
      h += `<label class="small"><input type="checkbox" id="castOver" ${A.over ? 'checked' : ''}> Overchannel: maximum damage${+c.overUses ? ` (you take ${(+c.overUses + 1) * A.slot}d12 Necrotic)` : ' (first use since your Long Rest: no cost)'}</label>`;
    if (A.sp && !A.sp.feature && d && d.school === 'Evocation' && (d.area || d.save) && P(c).has('Sculpt Spells')) h += `<p class="small muted">Sculpt Spells: up to ${1 + (A.slot || A.lvl || 0)} creatures of your choice in its area succeed on the save and take no damage.</p>`;
    if (n.hits > 1) h += `<p class="small">${A.hit} of ${n.hits}: each one is its own attack roll.</p>`;
    const ms = Object.values(A.msaves), noDmg = !n.parts.length, landed = ['hit', 'crit', 'fail'].includes(A.outcome) || (['saved', 'miss'].includes(A.outcome) && d && (A.outcome === 'miss' ? d.potent : d.saveHalf) && !noDmg)
      || (A.outcome === 'multi' && (A.multi || []).some(id => A.msaves[id] === 'fail' || (A.msaves[id] === 'saved' && d && d.saveHalf && !noDmg)));
    const done = A.dmgDone || (A.outcome && A.outcome !== 'hit?' && (!landed || noDmg));
    if (n.kind === 'util') { h += A.paid ? `<p class="result">${A.castDone || '<b class="hit">Cast.</b>'}</p>` : '<button class="primary wide" data-act="castNow">Cast</button>'; }
    else if (n.kind === 'heal' || n.kind === 'auto') { if (!A.dmgDone) h += damageStep(c, n, target); }
    else if (!A.outcome && n.kind === 'save' && multi && A.multi.length > 1) {
      h += `<p class="instr">Each target makes a <b>${ABN[d.save]} save against DC ${n.dc}</b>${d.saveHalf ? ' (half damage on a success)' : ''}.</p>${d.save === 'dex' ? coverSel('atkCover', A.cover, 'Their cover (adds to DEX saves)') : ''}${auto() ? '<button class="primary wide" data-act="saveAll">Roll their saves</button>' : ''}`
        + A.multi.map(id => { const e = S.enemies.find(x => x.id == id) || {}; return `<div class="row gap"><span>${esc(e.name)}</span><button class="small ${A.msaves[id] === 'fail' ? 'primary' : 'ghost'}" data-act="msv" data-id="${id}" data-v="fail">Failed</button><button class="small ${A.msaves[id] === 'saved' ? 'primary' : 'ghost'}" data-act="msv" data-id="${id}" data-v="saved">Saved</button></div>`; }).join('')
        + `<button class="primary wide" data-act="atkSet" data-v="multi" ${A.multi.every(id => A.msaves[id]) ? '' : 'disabled'}>Done</button>`;
    }
    else if (!A.outcome && n.kind === 'save') {
      h += `<p class="instr">The target makes a <b>${ABN[d.save]} save against DC ${n.dc}</b>${d.saveHalf ? ' (half damage if it saves)' : ''}.</p>${d.save === 'dex' ? coverSel('atkCover', A.cover, 'Its cover (adds to its DEX save)') : ''}
        ${auto() && n.m ? '<button class="primary wide" data-act="saveRoll">Roll its save</button>' : ''}
        <div class="row gap"><button class="primary" data-act="atkSet" data-v="fail">It failed</button><button class="danger" data-act="atkSet" data-v="saved">It saved</button></div>`;
    } else if (!A.outcome) {
      h += advSeg(A.adv) + `<div class="row gap"><label>Cover <select id="atkCover">${[['', 'None'], ['half', 'Half (+2 AC)'], ['three-quarters', 'Three-quarters (+5 AC)'], ['total', 'Total']].map(([v, l]) => `<option value="${v}" ${(A.cover || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
        + `${rangedNow() ? `<label class="small"><input type="checkbox" id="atkLong" ${A.longRange ? 'checked' : ''}> Long range</label><label class="small"><input type="checkbox" id="atkNear" ${A.near ? 'checked' : ''}> Enemy within 5 ft</label>` : ''}</div>`
        + sightSel('atkSight', A.sight) + (near5Matters(target) ? near5Box('atkW5', A.w5, rangedNow()) : '') + extraIn(A.extra)
        + (wm => (wm && wm.mastery && P(c).has('Tactical Master') ? `<label>Mastery (Tactical Master) <select id="atkMastery">${[wm.mastery].concat(['Push', 'Sap', 'Slow'].filter(x => x !== wm.mastery)).map(x => `<option ${x === (A.mastery || wm.mastery) ? 'selected' : ''}>${x}</option>`).join('')}</select></label>` : ''))(A.w && wpOf(c, P(c), A.w))
        + (vd => (vd && !rangedNow() && !c.sidekick ? `<label class="small"><input type="checkbox" id="atkTwo" ${A.w.twoHands && !c.shield ? 'checked' : ''} ${c.shield ? 'disabled' : ''}> Two hands (Versatile: ${esc(vd.slice(2))})${c.shield ? ', not with a Shield' : ''}</label>` : ''))(A.w && propsOf(wpOf(c, P(c), A.w)).find(x => x.startsWith('V:')));
      const cm = A.cond || {}, ab = n.bonus - (cm.penalty || 0), py = target && T.foeParry(monOf(target)), cw = [A.why.length && `Advantage from ${A.why.join(', ')}`, (cm.adv || []).length && `Advantage: ${cm.adv.join(', ')}`, (cm.dis || []).length && `Disadvantage: ${cm.dis.join(', ')}`, cm.coverAC && `${cm.cover[0].toUpperCase() + cm.cover.slice(1)} cover: +${cm.coverAC} to its AC`, cm.penalty - (cm.coverAC || 0) && `-${cm.penalty - (cm.coverAC || 0)} from Exhaustion`, cm.autoFail,
        cm.autoCrit && 'A hit is a Critical Hit (within 5 ft)', !auto() && py && !(py.melee && rangedNow()) && `${target.name} can use ${py.name} as a Reaction: +${py.n} AC against a hit`].filter(Boolean);
      if (cw.length) h += `<p class="small muted">${esc(cw.join('. '))}</p>`;
      h += auto() ? `<button class="primary wide" data-act="atkRoll" ${cm.autoFail ? 'disabled' : ''}>Roll attack (d20 ${T.sign(ab)})</button>`
        : `<p class="instr">Roll <b>${A.adv === 'normal' ? 'd20' : '2d20, keep ' + (A.adv === 'adv' ? 'higher' : 'lower')} ${T.sign(ab)}</b>${fxHint(P(c).d20Dice('attack').concat(extraFx(A.extra)))}${target ? ` vs AC ${esc(target.ac)}` : ''}</p>
           <div class="row gap"><button class="danger" data-act="atkSet" data-v="miss">Miss</button><button class="primary" data-act="atkSet" data-v="hit">Hit</button><button data-act="atkSet" data-v="crit">Crit (nat ${n.crit < 20 ? n.crit + '-' : ''}20)</button></div>`;
      if (n.why && n.why.length) h += `<p class="small muted">Counted in: ${esc(n.why.join(', '))}</p>`;
    } else {
      h += `<p class="result">${A.rollText || ''} <b class="${A.outcome}">${{ hit: 'Hit!', crit: 'Critical hit!', miss: 'Miss', 'hit?': 'Hit?', fail: 'Failed the save', saved: 'Saved', multi: `${(A.multi || []).filter(id => A.msaves[id] === 'fail').length} of ${(A.multi || []).length} failed` }[A.outcome]}</b></p>`;
      if (A.outcome === 'fail' && !A.dmgDone && target && lrLeft(target) > 0) h += `<button class="small" data-act="lrUse">Use Legendary Resistance (${lrLeft(target)} left)</button>`;
      if (A.outcome === 'hit?') h += `<div class="row gap"><button class="danger" data-act="atkSet" data-v="miss">It missed</button><button class="primary" data-act="atkSet" data-v="hit">It hit</button></div>`;
      else if (A.outcome === 'miss' && A.sp && !A.sp.feature && d && d.attack && !A.sought && metaOpts(c).some(o => o.name === 'Seeking Spell')) h += `<button class="small" data-act="seek">Seeking Spell: roll the attack again (${metaOpts(c).find(o => o.name === 'Seeking Spell').cost.n} SP)</button>`;
      else if (landed && noDmg) h += `<p class="small">${esc(d && d.condition ? `The target is ${d.condition}.` : 'It takes effect.')}</p>`;
      else if (!done) h += damageStep(c, n, target);
    }
    if (A.dmgDone && n.kind !== 'attack' && n.kind !== 'save') h += `<p class="result">${A.rollText || ''}</p>`;
    if (A.paid && d && (d.shape || (n.kind === 'util' && summons(d)))) h += `<button class="wide" data-act="castCreature">${d.shape ? 'Take the form' : `Add the creature${(d.summon || {}).count > 1 ? `s (${d.summon.count})` : ''} to the party`}</button>`;
    if (done && A.hit < n.hits) h += `<button class="primary wide" data-act="nextHit">Next one (${A.hit + 1} of ${n.hits})</button>`;
    // Words of Creation (extraTarget: [spells]): the spell takes a second target within 10 ft of the first
    const xt = A.sp && !A.second && (A.dmgDone || done) && P(c).list.find(e => !e.item && [].concat(e.def.extraTarget || []).some(x => sameName(x, A.sp.name)));
    if (xt) h += `<button class="wide" data-act="secondTarget">Second target within 10 ft (${esc(xt.name)})</button>`;
    // afterCast: { castTime, slot, school, spellClass, minLevel, cantrip, damage }: a feature offered right after such a spell (Battle Magic's attack, Bewitching Magic's Misty Step)
    if (A.sp && !A.sp.feature && A.paid && d) { const ys = P(c).list.filter(e => !e.item && e.def.afterCast && fitsCast(e.def.afterCast, d));
      if (ys.length) h += `<div class="row gap wrap">${ys.map(y => `<button class="small" data-act="${y.def.toggle && !y.def.use ? 'toggle' : 'feat'}" data-n="${esc(y.name)}">Also: ${esc(y.name)}</button>`).join('')}</div>`; }
    if (A.sp && d) h += `${d.area && A.dmgDone ? '<p class="small muted">Area spell: give the same damage to the others it caught with their Damage box.</p>' : ''}<details><summary class="small muted">Spell text</summary><p class="small">${esc(d.text || '')}</p></details>`;
    h += `<div class="row end gap">${A.sp && !A.paid && (A.sp.custom || !C().build) ? '<button class="ghost danger small" data-act="spellDel">Remove spell</button>' : ''}<button class="ghost" data-act="close">${done || A.paid ? 'Done' : 'Cancel'}</button></div>`;
    $('dlgBody').innerHTML = h;
  }
  // I roll: the damage is asked per type when the parts differ and the target resists, ignores or fears one of them
  const perType = (n, target) => { if (n.kind === 'heal' || !target) return null; const ts = [...new Set(n.parts.map(x => x.type || ''))]; return ts.length > 1 && T.caresAbout(foeDef(target), ts) ? ts : null; };
  function damageStep(c, n, target) {
    const heal = n.kind === 'heal', crit = A.outcome === 'crit', half = A.outcome === 'saved' || A.outcome === 'miss';
    const riders = heal ? [] : T.ridersFor(HERO().riders, A.sp ? { spell: true } : A.w).filter(r => (!r.whenOn || isOn(c, r.whenOn)) && (!r.cost || !tracked(c, r.cost.res) || left(tracked(c, r.cost.res)) >= r.cost.n));
    let h = riders.length ? `<h3>On this hit…</h3>` + riders.map(r => `<fieldset class="rider"><legend>${esc(r.name)}</legend><p class="small muted">${esc(r.ask)}</p><div class="chips">
      ${r.options.map((o, i) => slotOf(o) && (!slotOpen(c, slotOf(o)) || (slotBlocked(c) && !A.force && !(slotOf(o) === 1 && freeSmite(c)))) ? '' : `<button class="chip ${A.picks.some(x => x.id === r.id && x.i === i) ? 'on' : ''}" data-act="pick" data-id="${r.id}" data-i="${i}">${esc(o.label.replace(/HALFLVL|PB/g, t => t === 'PB' ? T.prof(c) : Math.ceil(T.level(c) / 2)))}</button>`).join('')}
      </div></fieldset>`).join('') : '';
    const emp = !heal && A.sp && !A.sp.feature && metaOpts(c).find(o => o.name === 'Empowered Spell');
    if (emp) h += `<label class="small"><input type="checkbox" id="mmEmp" ${A.empower ? 'checked' : ''}> Empowered Spell (${emp.cost.n} SP): ${auto() ? `roll up to ${Math.max(1, P(c).mods.cha)} low damage dice again` : `roll up to ${Math.max(1, P(c).mods.cha)} of the damage dice again before you type the total`}</label>`;
    const who = heal ? (S.roster[A.ally] || HERO()).char.name || 'hero' : target && target.name;
    if (auto()) h += `<button class="primary wide" data-act="dmgRoll">Roll ${heal ? 'healing' : 'damage'}${who ? ` ${heal ? 'for' : 'on'} ${esc(who)}` : ''} (${n.parts.map(x => T.diceLabel(x.dice, crit)).join(' + ')})</button>`;
    else h += `<p class="instr">Roll <b>${n.parts.map(x => `${T.diceLabel(x.dice, crit)}`).join(' + ')}</b>${n.parts.length > 1 ? ` <span class="small muted">(${n.parts.map(x => esc(x.label)).join(' + ')})</span>` : ''}${crit ? ' <span class="small">(dice doubled for the crit)</span>' : ''}${half ? ' <span class="small">(type the full roll: it is halved for you)</span>' : ''}</p>
      <div class="row gap">${perType(n, target) ? perType(n, target).map(t => `<label class="small">${esc(t)} <input type="number" inputmode="numeric" min="0" data-dtype="${esc(t)}" class="narrow"></label>`).join(' ') : `<input type="number" id="dmgIn" inputmode="numeric" min="0" placeholder="Total ${heal ? 'healing' : 'damage'}" aria-label="${heal ? 'Healing' : 'Damage'} you rolled">`}<button class="primary" data-act="dmgEnter">Apply${who ? ` to ${esc(who)}` : ''}</button></div>`;
    return h;
  }
  // A weapon miss: Graze and the like (the engine's onMiss).
  function graze() {
    if (!A.w) return; const c = C(), p = P(c), wp0 = wpOf(c, p, A.w), wp = wp0 && A.mastery && wp0.mastery ? Object.assign({}, wp0, { mastery: A.mastery }) : wp0, t = targetNow(); if (!wp) return;   // Tactical Master's swap
    const xs = HS.onMiss(c, p, env(), { target: t, wp }); if (!xs.length) return;
    const n = t ? damageFoe(t, xs.map(x => ({ amount: x.amount, type: x.type || wp.dmgType || A.w.dmgType || '' }))).total : xs.reduce((s, x) => s + x.amount, 0);
    const msg = `<b>${esc(A.w.name)}</b> misses, but ${esc(xs.map(x => x.text).join(', '))}${t ? ` → ${esc(t.name)} ${t.hp}/${t.maxHp} HP` : ''}${noteHtml(xs.notes)}`;
    A.rollText = (A.rollText || '') + `<br>${msg}`; log(msg); toast(msg);
  }
  // base: the weapon's own roll ({ text: "2d6[1,5] +3" }), so Great Weapon Fighting and Savage Attacker can reroll it.
  function finishDamage(total, text, base, typed) {
    pay();
    const n = atkNow(), target = targetNow(), picks = picksNow(), note = text ? ` <span class="muted">(${text})</span>` : '';
    let msg;
    if (n.kind === 'heal') {
      const ch = (S.roster[A.ally] || HERO()).char; if (+ch.hp === 0) ch.deathSaves = { successes: 0, failures: 0 };
      if (A.def && A.def.heal && A.def.heal.full) { total = Math.max(0, HS.maxHp(ch, P(ch)) - +ch.hp); text = 'all of its Hit Points';   // Power Word Heal
        const gone = ['charmed', 'frightened', 'paralyzed', 'poisoned', 'stunned'].filter(k => (ch.conditions || {})[k]); gone.forEach(k => { ch.conditions[k] = false; });
        if (gone.length) A.healNote = `${gone.join(', ')} ends.`; }
      HS.heal(ch, P(ch), total); if (A.def && A.def.heal && A.def.heal.temp) ch.tempHp = Math.max(+ch.tempHp || 0, total);   // healTemp: as many Temporary HP (Somnolent Stimulation)
      msg = `<b>${esc(n.name)}</b> heals ${esc(ch.name || 'hero')} for <b>${total}</b>${A.def && A.def.heal && A.def.heal.full ? ' (all of it)' : note} → ${ch.hp}/${HS.maxHp(ch, P(ch))} HP${A.healNote ? `. ${esc(A.healNote)}` : ''}`; A.healNote = '';
      // Blessed Healer: a slot spell that heals someone else heals you for 2 + slot level
      const me = C(); if (A.slot > 0 && !A.sp.feature && ch !== me && P(me).hooks.blessedHealer) { const k = 2 + A.slot + (A.high ? 1 : 0); HS.heal(me, P(me), k); msg += `<br>${esc(me.name || 'You')}: <b>${k}</b> HP back (Blessed Healer) → ${me.hp}/${HS.maxHp(me, P(me))} HP`; }
    } else {
      let parts = typed || [{ amount: total, type: n.type }];
      if (A.def && A.def.killAt && target && +target.hp <= A.def.killAt) { total = +target.hp; parts = [{ amount: total, type: '' }]; A.killed = true; }   // Power Word Kill: 100 HP or fewer, it dies
      if (A.outcome === 'saved' || A.outcome === 'miss') { total = Math.floor(total / 2);parts = parts.length === 1 ? [{ amount: total, type: parts[0].type }] : parts.map(x => ({ amount: Math.floor(x.amount / 2), type: x.type })); }   // a miss reaches here only with Potent Cantrip
      T.spendRiders(HERO().riders, picks);
      HERO().riders = HERO().riders.filter(r => !(r.temp && r.temp.once && picks.some(x => x.id === r.id)));   // a smite is spent
      picks.filter(x => slotOf(x)).forEach(x => {   // Divine Smite: the free cast first, else the slot (or the lowest higher one)
        const c = C(), free = slotOf(x) === 1 && freeSmite(c), lv = Object.keys(c.spellSlots || {}).map(Number).sort((a, b) => a - b).find(l => l >= slotOf(x) && +c.spellSlots[l].max - (+c.spellSlots[l].used || 0) > 0);
        if (free) { free.used = (+free.used || 0) + 1; log(`${esc(x.name)}: free cast (Paladin's Smite).`); } else if (lv) { c.spellSlots[lv].used = (+c.spellSlots[lv].used || 0) + 1; if (S.combat) c.slotTurn = turnKey(); log(`${esc(x.name)}: a level ${lv} slot is spent.`); }
      });
      picks.forEach(x => { const r = HERO().riders.find(y => y.id === x.id), t = r && r.cost && tracked(C(), r.cost.res); if (t) t.used = (+t.used || 0) + r.cost.n; });
      if (picks.some(x => slotOf(x)) && P(C()).has('Smite of Protection')) { S.roster.forEach(h => addFx(h.char, { name: 'Smite of Protection', text: 'Half Cover: +2 AC and DEX saves.', mods: { acBonus: 2, fx: [{ type: 'save', target: 'dex', value: 2 }] }, until: S.round + 1 }));
        log('<b>Smite of Protection</b>: you and your allies in the aura have Half Cover (+2 AC and DEX saves) until the start of your next turn.'); }
      const notes = picks.filter(x => x.note).map(x => `${x.name}: ${x.note}`);
      // what the engine adds on a weapon hit: Weapon Mastery, Savage Attacker, Great Weapon Fighting, Goliath boons, Piercer...
      const c = C(), wp0 = A.w && wpOf(c, P(c), A.w), wp = wp0 && A.mastery && wp0.mastery ? Object.assign({}, wp0, { mastery: A.mastery }) : wp0, extra = wp && ['hit', 'crit'].includes(A.outcome) ? HS.onHit(c, P(c), env(), { target, wp, crit: A.outcome === 'crit', adv: A.adv, natural: A.nat, base }) : [];
      const hostNotes = extra.notes || [];
      total += extra.reduce((s, x) => s + x.amount, 0); parts = parts.concat(extra.map(x => ({ amount: x.amount, type: x.type || n.type })));
      // each target's share: a hit, a failed save; half (or none) on a made one
      const hits = A.outcome === 'multi' ? (A.multi || []).map(id => [S.enemies.find(e => e.id == id), A.msaves[id] === 'fail' ? 1 : A.def && A.def.saveHalf ? 0.5 : 0]).filter(x => x[0] && x[1]) : target ? [[target, 1]] : [];
      // its damage-cutting reaction (Uncanny Dodge, Unstoppable, Resilient Flesh) on an attack that hits it, while its Reaction and uses last
      const wd = hits.length === 1 && ['hit', 'crit'].includes(A.outcome) && T.foeWard(monOf(target)), wa = wd && monOf(target).reactions[wd.i], wk = wd && 'reactions' + wd.i;
      if (wd && !(wd.melee && rangedNow()) && !foeSpent(target, wa, wk) && (S.combat ? T.spendTurn(turnOf(target), 'reaction', { conds: target.conditions }).ok : target.reactRound !== S.round)) {
        target.reactRound = S.round; if (T.foeLimit(wa)) foeSpend(target, wk);
        const k = wd.cut === 'zero' ? 0 : wd.cut === 'half' ? 0.5 : null, cut = k === null ? T.roll(wd.cut).total : 0, sum = parts.reduce((x, y) => x + y.amount, 0);
        let left = k === null ? Math.max(0, sum - cut) : Math.floor(sum * k);
        parts = parts.map(x => { const a = Math.min(x.amount, left); left -= a; return Object.assign({}, x, { amount: a }); }); total = parts.reduce((x, y) => x + y.amount, 0);
        hostNotes.push(`${target.name} uses ${wa.name} (its Reaction): ${k === 0 ? 'no damage' : k ? 'half damage' : `${cut} less damage`}`);
      }
      const res = hits.map(([t, f]) => [t, damageFoe(t, parts.map(x => Object.assign({}, x, { amount: Math.floor(x.amount * f) })), { crit: A.outcome === 'crit' }), f]);
      const one = res.length === 1 ? res[0][1].total : total, dealt = res.reduce((s, r) => s + r[1].total, 0);
      C().lastDealt = dealt;   // LAST in a feature's use: the damage you just dealt (Vampiric Bite's heal)
      msg = `<b>${esc(n.name)}</b> ${A.outcome === 'crit' ? 'crits' : 'hits'}${res.length === 1 ? ` ${esc(res[0][0].name)}` : ''} for <b>${one}</b>${res.length === 1 && one !== total ? ` (of ${total})` : ''} ${esc([...new Set(parts.map(x => x.type).filter(Boolean))].join(' + '))}${A.outcome === 'saved' ? ' (saved: half)' : A.outcome === 'miss' ? ' (missed: half, Potent Cantrip)' : ''}${note}${extra.length ? ` <span class="muted">(+ ${esc(extra.map(x => x.text).join(', '))})</span>` : ''}${noteHtml(hostNotes.concat(...res.map(r => r[1].notes)))}`;
      if (res.length === 1) msg += ` → ${res[0][0].hp}/${res[0][0].maxHp} HP${res[0][0].hp <= 0 ? ' <b>Down!</b>' : ''}`;
      else if (res.length > 1) msg += '<br>' + res.map(([t, r, f]) => `${esc(t.name)} takes ${r.total}${f < 1 ? ' (half)' : ''} → ${t.hp}/${t.maxHp}${t.hp <= 0 ? ' <b>Down!</b>' : ''}`).join('<br>');
      if (A.def && A.def.drainTemp && dealt) { const tv = Math.floor(dealt * A.def.drainTemp); C().tempHp = Math.max(+C().tempHp || 0, tv); msg += `<br>${esc(C().name || 'You')} gains ${tv} Temporary HP.`; }   // use.drainTemp: 0.5 (Radiance of the Crystal Gem Dragon)
      if (A.def && A.def.drain && dealt) { const hv = Math.floor(dealt * A.def.drain); T.applyHeal(C(), hv); msg += `<br>${esc(C().name || 'You')} regains ${hv} HP.`; }   // Vampiric Touch
      // Improved Blessed Strikes with Potent Spellcasting: a Cleric cantrip that deals damage gives 2 x WIS Temporary HP (to you here)
      const pc = P(c); if (A.sp && !A.lvl && dealt && pc.has('Improved Blessed Strikes') && pc.list.some(e => e.name === 'Blessed Strikes' && (e.choice || {}).name === 'Potent Spellcasting') && ((A.def || {}).classes || []).includes('Cleric')) {
        const v = 2 * Math.max(0, pc.mods.wis); if (v > (+c.tempHp || 0)) { c.tempHp = v; msg += `<br>${esc(c.name || 'You')}: ${v} Temporary HP (Potent Spellcasting).`; } }
      if (notes.length) msg += `<br>${notes.map(esc).join('<br>')}`;
    }
    log(msg); toast(msg); A.dmgDone = true; A.rollText = msg; renderAttack(); render();
  }

  // ---------- edit dialog ----------
  function openEdit() {
    const c = C();
    const field = (id, label, v, type = 'text') => `<label>${label}<input id="ed-${id}" type="${type}" value="${esc(v)}"></label>`;
    $('dlgBody').innerHTML = `<h2>Edit hero</h2><div class="grid2">
      ${field('name', 'Name', c.name)}${field('race', 'Species', c.race)}${field('className', 'Class', c.className)}${field('subClass', 'Subclass', c.subClass)}
      ${field('level', 'Level', c.level, 'number')}${field('ac', 'AC', c.ac, 'number')}${field('maxHp', 'Max HP', c.maxHp, 'number')}${field('speed', 'Speed', c.speed)}</div>
      <h3>Ability scores and saves</h3><div class="grid3">${T.ABILS.map(a => `<label>${ABN[a]}<input id="ed-st-${a}" type="number" value="${esc(c.stats[a])}"><span class="small"><input type="checkbox" id="ed-sv-${a}" ${c.saves[a] ? 'checked' : ''}> save prof</span></label>`).join('')}</div>
      <details><summary>Skills</summary><div class="grid2">${Object.keys(T.SKILLS).map(s => `<label class="small"><select id="ed-sk-${s}"><option value="">–</option><option value="p" ${c.skills[s] && !c.expertise[s] ? 'selected' : ''}>Prof</option><option value="e" ${c.expertise[s] ? 'selected' : ''}>Expert</option></select> ${T.SKILL_NAMES[s]}</label>`).join('')}</div></details>
      <h3>Weapons</h3><div id="ed-weapons">${(c.weapons || []).map(weaponRow).join('')}</div><button class="ghost small" data-act="addWeapon">Add weapon</button>
      <h3>Uses (resources)</h3><div id="ed-res">${(c.trackers || []).filter(t => +t.max > 0).map(resRow).join('')}</div><button class="ghost small" data-act="addRes">Add resource</button>
      <h3>Spell slots</h3><div class="grid3">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<label class="small">Lv ${n}<input id="ed-slot-${n}" type="number" min="0" value="${esc(c.spellSlots[n] ? c.spellSlots[n].max : 0)}"></label>`).join('')}</div>
      <div class="row end gap"><button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="saveEdit">Save</button></div>`;
    $('dlg').showModal();
  }
  function weaponRow(w = {}) {
    return `<div class="wrow" data-id="${w.id || uid()}"><input placeholder="Name" value="${esc(w.name || '')}" data-f="name" aria-label="Weapon name">
      <select data-f="ability" aria-label="Ability">${T.ABILS.map(a => `<option value="${a}" ${(w.ability || 'str') === a ? 'selected' : ''}>${ABN[a]}</option>`).join('')}</select>
      <input placeholder="1d8" value="${esc(w.dmgDice || '')}" data-f="dmgDice" aria-label="Damage dice" class="narrow">
      <input placeholder="Type" value="${esc(w.dmgType || '')}" data-f="dmgType" aria-label="Damage type" class="narrow">
      <select data-f="range" aria-label="Melee or ranged"><option value="melee" ${T.weaponKind(w) === 'melee' ? 'selected' : ''}>Melee</option><option value="ranged" ${T.weaponKind(w) === 'ranged' ? 'selected' : ''}>Ranged</option></select>
      <label class="small"><input type="checkbox" data-f="isProf" ${w.isProf !== false ? 'checked' : ''}> prof</label>
      <button class="small ghost" data-act="rowDel" aria-label="Remove weapon">✕</button></div>`;
  }
  function resRow(t = {}) {
    return `<div class="wrow" data-id="${t.id || uid()}"><input placeholder="Name" value="${esc(t.name || '')}" data-f="name" aria-label="Resource name">
      <input type="number" min="1" value="${esc(t.max || 1)}" data-f="max" aria-label="Uses" class="narrow">
      <select data-f="recharge" aria-label="Recharge"><option value="long" ${t.recharge === 'long' ? 'selected' : ''}>Long Rest</option><option value="short" ${t.recharge === 'short' ? 'selected' : ''}>Short Rest</option><option value="shortOne" ${t.recharge === 'shortOne' ? 'selected' : ''}>1 per Short</option></select>
      <button class="small ghost" data-act="rowDel" aria-label="Remove resource">✕</button></div>`;
  }
  function saveEdit() {
    const c = C(), v = id => $('ed-' + id).value;
    ['name', 'race', 'className', 'subClass', 'level', 'ac', 'speed'].forEach(k => { c[k] = v(k); });
    const oldMax = +c.maxHp; c.maxHp = v('maxHp'); if (+c.hp === oldMax || +c.hp > +c.maxHp) c.hp = c.maxHp;
    T.ABILS.forEach(a => { c.stats[a] = +v('st-' + a) || 10; c.saves[a] = $('ed-sv-' + a).checked; });
    Object.keys(T.SKILLS).forEach(s => { const x = v('sk-' + s); c.skills[s] = !!x; c.expertise[s] = x === 'e'; });
    const rows = sel => [...document.querySelectorAll(sel + ' .wrow')].map(r => { const o = { id: +r.dataset.id }; r.querySelectorAll('[data-f]').forEach(i => { o[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; }); return o; });
    const oldW = Object.fromEntries((c.weapons || []).map(w => [w.id, w]));
    c.weapons = rows('#ed-weapons').filter(w => w.name).map(w => ({ ...(oldW[w.id] || {}), ...w }));
    const oldT = Object.fromEntries((c.trackers || []).map(t => [t.id, t]));
    c.trackers = (c.trackers || []).filter(t => !(+t.max > 0)).concat(rows('#ed-res').filter(t => t.name).map(t => ({ used: 0, ...(oldT[t.id] || {}), ...t, max: +t.max || 1 })));
    [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(n => { const s = c.spellSlots[n] || (c.spellSlots[n] = { max: 0, used: 0 }); s.max = +v('slot-' + n) || 0; s.used = Math.min(s.used, s.max); });
    $('dlg').close(); render();
  }

  // ---------- add a spell: one the app knows (by name), or your own ----------
  function openSpell() {
    $('dlgBody').innerHTML = `<h2>Add a spell</h2>
      <p class="muted small">Pick a spell from the list and its rules come with it. For one the app doesn't know, type the name and fill in how it works.</p>
      <label>Name<input id="sp-name" list="spellList" placeholder="Spell name"></label>
      <datalist id="spellList">${Object.values(E.SPELLS || {}).map(d => `<option value="${esc(d.name)}">`).join('')}</datalist>
      <h3>Only for your own spell</h3>
      <div class="grid2"><label>Level (0 = cantrip)<input id="sp-level" type="number" min="0" max="9" value="0"></label>
      <label>How it lands<select id="sp-kind"><option value="attack">Spell attack roll</option>${T.ABILS.map(a => `<option value="${a}">${ABN[a]} save</option>`).join('')}<option value="auto">Always hits</option><option value="none">No roll</option></select></label>
      <label>Damage dice<input id="sp-dice" placeholder="e.g. 1d10 or 4d6"></label><label>Damage type<input id="sp-type" placeholder="e.g. Force"></label></div>
      <label class="small"><input type="checkbox" id="sp-half"> half damage on a successful save</label>
      <label class="small"><input type="checkbox" id="sp-conc"> needs Concentration</label>
      <label>What it does (optional)<textarea id="sp-text" rows="2"></textarea></label>
      <div class="row end gap"><button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="spellSave">Add</button></div>`;
    $('dlg').showModal();
  }

  // ---------- a creature for the party: a companion (familiar, Primal Companion, summon) or a Wild Shape form ----------
  let pickFor = null;   // { kind: 'companion' | 'wild', q, s }; s: a spell's summon or shape ({ spell, conc, monster, filter, count, type, maxCr, not })
  const castCreature = () => { const d = A.def, c = C(); openCreatures(d.shape ? 'wild' : 'companion', Object.assign({ spell: d.name, conc: d.concentration && !A.noConc ? concKey(c) : '', slot: A.slot || A.lvl, via: A.sp.item || '' }, d.shape || (E.SUMMONS || {})[d.name] || d.summon,
    { also: summonAlso(c, d.name) })); };
  // Creatures a feature adds to a spell's choice (Pact of the Chain's special forms for Find Familiar): summonAlso: { 'Find Familiar': [names] }
  const summonAlso = (c, spell) => [...new Set(P(c).list.filter(e => !e.item && e.def.summonAlso).flatMap(e => [].concat(e.def.summonAlso[spell] || [])))];
  // What a feature does to the creatures you bring (summonBoost: { spell: [names] | school | feature: true, via: the feature that cast it, slotOnly,
  //   type (only creatures of that type), monster (only those), tempHp, hp, ac, resist, immune, speed ('fly 40ft'), asType ('Fey'), note, features: [{ name, desc, max, recharge }], weapons: [...] }): Investment of the Chain Master, Durable Summons
  function summonBoosts(c, s, M) {
    const p = P(c), sp = E.findSpell && E.findSpell(s.spell);
    return p.list.filter(e => !e.item && (e.def.summonBoost || (e.choice && e.choice.summonBoost))).flatMap(e => [].concat(e.def.summonBoost || [], (e.choice && e.choice.summonBoost) || []).map(b => [b, e.ctx || p.ctx, e.name])).filter(([b]) =>
      (!b.spell || [].concat(b.spell).includes(s.spell)) && (!b.school || (sp && [].concat(b.school).includes(sp.school))) && (!b.feature || (E.SUMMONS[s.spell] || {}).feature)
      && (!b.via || String(s.via || '').startsWith(b.via)) && (!b.whenOn || isOn(c, b.whenOn)) && (!b.slotOnly || +s.slot > 0) && (!b.type || new RegExp(b.type, 'i').test(M.type)) && (!b.monster || [].concat(b.monster).includes(M.name)));
  }
  function boostCreature(c, s, f, M) {
    const out = [];
    summonBoosts(c, s, M).forEach(([b, ctx, from]) => applyBoost(b, ctx, from, f, out));
    return out.length ? ` ${out.join(', ').replace(/, \(/g, ' (')}.` : '';
  }
  function applyBoost(b, ctx, from, f, out) {
    {
      const n = x => { const v = String(F.dice(x, ctx)); return /d/.test(v) ? T.roll(v).total : Math.max(0, E.content.sumOf(v, {})); };   // dice rolled; a sum ("2*7") worked out
      if (b.hpHalf) { f.maxHp = String(Math.max(1, Math.floor(+f.maxHp / 2))); f.hp = f.maxHp; out.push('half HP'); }
      if (b.hp) { const k = n(b.hp); f.maxHp = String(+f.maxHp + k); f.hp = String(+f.hp + k); out.push(`+${k} HP`); }
      if (b.tempHp) { const k = n(b.tempHp); f.tempHp = String(Math.max(+f.tempHp || 0, k)); out.push(`${k} Temporary HP`); }
      if (b.resist) { f.resist = [...new Set((f.resist || []).concat(b.resist))]; out.push(`Resistance to ${[].concat(b.resist).join(', ')}`); }
      if (b.immune) { f.immune = [...new Set((f.immune || []).concat(b.immune))]; out.push(`Immunity to ${[].concat(b.immune).join(', ')}`); }
      if (b.speed) { const sp = {}; [f.speed, b.speed].join(',').split(',').map(x => x.trim()).filter(Boolean).forEach(x => { const m = /^(?:(\w+)\s+)?(\d+)/.exec(x); if (m) { const k = m[1] || 'walk'; sp[k] = Math.max(sp[k] || 0, +m[2]); } });   // a Speed it has already stays if it is faster
        f.speed = Object.entries(sp).map(([k, v]) => (k === 'walk' ? `${v}ft` : `${k} ${v}ft`)).join(', '); out.push(b.speed); }
      if (b.ac) { const k = n(b.ac); f.ac = String(+f.ac + k); out.push(`+${k} AC`); }
      if (b.asType) { f.race = `${f.race} (${b.asType})`; out.push(`a ${b.asType}`); }
      (b.features || []).forEach(x => (f.trackers = f.trackers || []).push({ id: uid(), name: x.name, max: x.max ? n(x.max) : 0, used: 0, recharge: x.recharge || null, desc: x.desc || '', source: from }));
      (b.weapons || []).forEach(w => (f.weapons = f.weapons || []).push(Object.assign({ id: uid(), isProf: true, range: 'melee', ability: 'str' }, w, w.toHit ? { atkBonus: n(w.toHit) } : {}, w.dmgDice ? { dmgDice: String(F.dice(w.dmgDice, ctx)) } : {})));
      if ((b.weapons || []).length) out.push(`${b.weapons.map(w => w.name).join(", ")} attack`);
      if (b.note) { f.notes = [f.notes, `${from}: ${b.note}`].filter(Boolean).join('\n'); }
      if (out.length || b.note) out.push(`(${from})`);
    }
  }
  // A feature's summons entry. choice: 'Spirit Bond' keeps the creatures whose type is the option picked for that feature.
  // ---------- a feature that makes something: a weapon (Pact of the Blade) or an item (Crafter, an Alchemist's bombs) ----------
  // use.weapon: { base: 'Dagger' | [names], pick: { range: 'melee', cat: ['simple', 'martial'], not: ['H'] }, types: ['Necrotic', ...], name: 'Pact Weapon',
  //   ability: 'cha' | 'finesse', bonus, until: 'long' | 'short' } adds an attack row (the feature's earlier one goes); pressing the button while it is there dismisses it.
  // use.item: { name | pick: [names], qty (a spec: 'pb'), until } puts it in the inventory; until: a rest of that kind takes it away again.
  let MAKE = null;
  const fitsWeapon = (n, f = {}) => { const w = F.WEAPONS[n]; return !!w && w.cat !== 'unarmed' && w.cat !== 'improvised' && (!f.range || w.range === f.range) && (!f.cat || [].concat(f.cat).includes(w.cat)) && !(f.not || []).some(x => w.props.some(y => y === x || y.startsWith(x + ':'))); };
  function makeAsk(e, use, label) {
    // a feature with a pick (formulae you learned): the items it always knows plus the ones picked
    const learned = !use.weapon && e.def && e.def.pick ? [].concat((C().choices || {})[e.def.pick.key] || []) : [];
    const w = use.weapon, it = use.item, opts = w ? (w.base ? [].concat(w.base) : Object.keys(F.WEAPONS).filter(n => fitsWeapon(n, w.pick))) : [...new Set([].concat(it.pick || it.name, learned))];
    MAKE = { name: e.name, use, label };
    if (opts.length === 1 && !(w && w.types)) return makeGo(opts[0], '');
    $('dlgBody').innerHTML = `<h2>${esc(label)}</h2><p class="small muted">${esc((use.note || e.def.text || '').slice(0, 300))}</p>
      <label>${w ? 'Which weapon' : 'Which one'} <select id="mkWhich">${opts.map(n => `<option>${esc(n)}</option>`).join('')}</select></label>
      ${w && w.types ? `<label>Damage type <select id="mkType"><option value="">Its own</option>${w.types.map(t => `<option>${esc(t)}</option>`).join('')}</select></label>` : ''}
      <div class="row end gap"><button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="makeGo">${w ? 'Conjure' : 'Make'}</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  function makeGo(choice, type) {
    const c = C(), p = P(c), m = MAKE; if (!m) return; const e = p.list.find(x => !x.item && x.name === m.name) || {}, ctx = e.ctx || p.ctx, w = m.use.weapon, it = m.use.item;
    let msg;
    if (w) { const wi = F.WEAPONS[choice] || {}, ranged = wi.range === 'ranged', name = `${w.name || m.name} (${choice})`;
      c.weapons = (c.weapons || []).filter(x => x.from !== m.name).concat(Object.assign({ id: uid(), name, ability: w.ability === 'finesse' ? (p.mods.dex > p.mods.str ? 'dex' : 'str') : w.ability || (ranged ? 'dex' : 'str'), dmgDice: w.dice || wi.dice, dmgType: type || w.dmgType || wi.type, isProf: true,
        range: ranged ? 'ranged' : 'melee', from: m.name }, w.bonus ? { atkBonus: +w.bonus, dmgBonus: +w.bonus } : {}, w.until ? { temp: w.until } : {}));
      msg = `<b>${esc(m.label)}</b>: ${esc(name)}${type ? `, ${esc(type)} damage` : ''} is on the Play page's attacks. Press the button again to dismiss it.`; }
    else { const qty = Math.max(1, F.scale(it.qty || 1, ctx)), own = (c.inventory = c.inventory || []).find(x => x.name === choice && x.from === m.name);
      if (own) own.qty = (+own.qty || 1) + qty; else c.inventory.push(Object.assign({ id: uid(), name: choice, qty, from: m.name }, it.until ? { temp: it.until } : {}));
      msg = `<b>${esc(m.label)}</b>: ${qty > 1 ? `${qty} x ` : ''}${esc(choice)} added to the inventory${it.until ? ` (until your next ${it.until === 'short' ? 'rest' : 'Long Rest'})` : ''}.${m.use.note ? ` ${esc(m.use.note)}` : ''}`; }
    MAKE = null; if ($('dlg').open) $('dlg').close(); log(msg); toast(msg); render();
  }
  // use.stock: 'store' keeps a creature of the enemy list at 0 HP in c.stock (stockMax: how many, the oldest goes); 'summon' brings one into the party
  let STOCK = null;
  function stockAsk(e, use, label) {
    const c = C(), store = use.stock === 'store', rec = use.stock === 'recruit', lim = F.scale(use.maxCr || 30, e.ctx || P(c).ctx);
    // recruit: a creature of the enemy list (of use.type, CR up to maxCr) joins the party as it is (Spiritfarer's Charmed Undead)
    const xs = rec ? S.enemies.filter(x => +x.hp > 0 && x.key && MONSTERS[x.key] && (!use.type || new RegExp(use.type, 'i').test(MONSTERS[x.key].type)) && window.Build.crNum(MONSTERS[x.key].cr) <= lim)
      : store ? S.enemies.filter(x => +x.hp <= 0 && x.key && MONSTERS[x.key]) : (c.stock || []);
    if (rec && !xs.length) return toast(`No ${use.type || 'creature'} of CR ${lim} or lower on the enemy list.`);
    if (!xs.length) return toast(store ? 'Nothing to store: the creature must be on the enemy list at 0 HP.' : 'Your dungeon is empty.');
    STOCK = { store, rec, label, max: Math.max(1, F.scale(use.stockMax || 1, e.ctx || P(c).ctx)), xs };
    $('dlgBody').innerHTML = `<h2>${esc(label)}</h2><p class="small muted">${rec ? 'It obeys you: it joins the party with its own sheet.' : store ? `It is kept Incapacitated in your dungeon (room for ${STOCK.max}).` : 'It appears within 30 ft and takes one action from its stat block, then returns.'}</p>
      <div class="chips">${xs.map((x, i) => `<button class="chip" data-act="stockPick" data-i="${i}">${esc(x.name)}</button>`).join('')}</div><div class="row end"><button class="ghost" data-act="close">Cancel</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  function stockPick(i) {
    const c = C(), m = STOCK, x = m && m.xs[i]; if (!x) return; c.stock = c.stock || [];
    if (m.rec) { const f = window.Build.sidekick(x.key, { any: true, cls: 'Companion', level: 1 }); f.name = x.name; f.hp = String(Math.min(+f.maxHp, +x.hp)); S.roster.push({ char: f, riders: [] }); S.enemies = S.enemies.filter(y => y !== x);
      log(`<b>${esc(m.label)}</b>: ${esc(x.name)} is Charmed and joins the party (${f.hp} HP). It goes back to the enemy list by hand if you or an ally damages it.`); }
    else if (m.store) { c.stock.push({ key: x.key, name: x.name }); S.enemies = S.enemies.filter(y => y !== x); let msg = `<b>${esc(m.label)}</b>: ${esc(x.name)} is stored in your dungeon.`;
      while (c.stock.length > m.max) msg += ` ${esc(c.stock.shift().name)} is released.`; log(msg); }
    else { const f = window.Build.sidekick(x.key, { any: true, cls: 'Companion', level: 1 }); f.name = `${x.name} (from your dungeon)`; S.roster.push({ char: f, riders: [] });
      log(`<b>${esc(m.label)}</b>: ${esc(x.name)} appears within 30 ft for one action of its stat block (your spell attack and DC if higher), then returns: remove it from the party after.`); }
    STOCK = null; $('dlg').close(); render();
  }
  // ---------- a feature that casts a spell you pick (Divine Intervention: any Cleric spell of level 5 or lower), free ----------
  // use.castPick: { list: 'Cleric' | [classes], maxLevel: 5, minLevel, school, names: [...], also: { 'Greater Divine Intervention': ['Wish'] }, lockAfter: { Wish: '2d4' } }
  let CP = null;
  function castPickAsk(e, cp, label, q) {
    const c = C(), p = P(c); CP = { name: e.name, cp, label, q: q || '' };
    const also = Object.entries(cp.also || {}).filter(([f]) => p.has(f)).flatMap(([, xs]) => xs);
    const mine = cp.prepared ? new Set((c.spells || []).map(x => String(x.name || x).toLowerCase())) : null;   // prepared: only the spells on your sheet
    const xs = Object.values(E.SPELLS || {}).filter(sp => also.includes(sp.name) || ((!cp.names || cp.names.includes(sp.name)) && (!mine || mine.has(sp.name.toLowerCase())) && (!cp.list || [].concat(cp.list).some(k => (sp.classes || []).includes(k)))
      && sp.level <= (cp.maxLevel == null ? 9 : /^\d+$/.test(String(cp.maxLevel)) ? +cp.maxLevel : F.scale(cp.maxLevel, e.ctx || p.ctx)) && sp.level >= (cp.minLevel || 0) && (!cp.school || [].concat(cp.school).includes(sp.school))))
      .filter(sp => !CP.q || sp.name.toLowerCase().includes(CP.q.toLowerCase())).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    $('dlgBody').innerHTML = `<h2>${esc(label)}</h2><p class="small muted">${cp.store ? 'Pick the spell: a slot of its level or higher is spent now, and it is cast when you release it.' : 'Pick the spell: it is cast without a slot.'}</p>
      <input id="cpQ" placeholder="Search spells" value="${esc(CP.q)}" aria-label="Search spells">
      ${xs.slice(0, 80).map(sp => `<button class="pickcard" data-act="castPicked" data-n="${esc(sp.name)}"><b>${esc(sp.name)}</b><span>${sp.level ? `Level ${sp.level}` : 'Cantrip'} · ${esc(sp.school || '')}</span></button>`).join('') || '<p class="muted">No spell fits.</p>'}
      <div class="row end"><button class="ghost" data-act="close">Cancel</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  function castPicked(name) {
    const c = C(), d = E.findSpell(name), m = CP; if (!d || !m) return;
    if (m.cp.store) { const ss = c.spellSlots || {}, lv = Object.keys(ss).map(Number).sort((a, b) => a - b).find(l => l >= (d.level || 0) && +ss[l].max - (+ss[l].used || 0) > 0);
      if (d.level && !lv) return toast(`No spell slot of level ${d.level} or higher left.`);
      if (lv && d.level) ss[lv].used = (+ss[lv].used || 0) + 1; c.lastSlot = d.level ? lv : 0;
      c.stored = Object.assign({}, c.stored, { [m.name]: { spell: d.name, slot: d.level ? lv : 0 } }); CP = null;
      log(`<b>${esc(m.label)}</b>: ${esc(d.name)} is held${d.level ? ` (a level ${lv} slot spent)` : ''}.`); $('dlg').close(); return render(); }
    const lk = (m.cp.lockAfter || {})[d.name];   // Greater Divine Intervention: after Wish, 2d4 Long Rests before it works again
    if (lk) { const n = T.roll(String(lk)).total; c.locks = Object.assign({}, c.locks, { [m.name]: n }); log(`<b>${esc(m.name)}</b> can't be used again for ${n} Long Rests (${esc(lk)}).`); }
    if (d.concentration && !m.cp.noConc) { endConcentration(c, `casting ${d.name}`); c.concentrating = d.name; c.concSlot = d.level; }
    log(`<b>${esc(m.label)}</b>: casts ${esc(d.name)} (no slot${m.cp.noConc && d.concentration ? ', no Concentration' : ''}).`); CP = null;
    A = { sp: { name: d.name, item: m.label }, def: d, lvl: d.level, slots: [], slot: 0, paid: true, ally: S.active, hit: 1, targetId: (S.enemies.find(x => x.hp > 0) || {}).id || '', adv: 'normal', why: [], outcome: null, picks: [], dmgDone: false };
    renderAttack(); if (!$('dlg').open) $('dlg').showModal(); render();
  }
  // A feature that keeps a list of party members (use.names: { key, max }): Gift of the Protectors' names in the Book of Shadows
  function namesAsk(feat, o) {
    const c = C(), have = c[o.key] || [], max = F.scale(o.max || 99, P(c).ctx);
    $('dlgBody').innerHTML = `<h2>${esc(feat)}</h2><p class="small muted">${esc(o.text || '')}${max < 99 ? ` Up to ${max}.` : ''}</p>
      <div class="chips">${S.roster.map(h => h.char.name || '').filter(Boolean).map(n => `<button class="chip ${have.includes(n) ? 'on' : ''}" data-act="nameTog" data-n="${esc(n)}" data-k="${esc(o.key)}" data-max="${max}" data-f="${esc(feat)}">${esc(n)}</button>`).join('') || '<span class="muted">Name your party members first.</span>'}</div>
      <div class="row end"><button class="ghost" data-act="close">Done</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  function featSummon(k) {
    const x = E.SUMMONS[k], ch = x.choice && (C().choices || {})[x.choice];
    return openCreatures('companion', Object.assign({ spell: k, slot: 0 }, x, ch ? { type: `^${ch}` } : {}));
  }
  function openCreatures(kind, s = null) {
    const c = C(); pickFor = pickFor && pickFor.kind === kind && pickFor.s === s ? pickFor : { kind, q: '', s };
    const f = s && (s.filter || s), lim = f && (f.maxCr === 'level' ? T.level(c) : f.maxCr), max = s ? (lim != null ? lim : 99) : kind === 'wild' ? window.Build.wildShapeCR(T.level(c), window.Build.wildShapeRule(c)) : 99, q = pickFor.q.toLowerCase();
    const fits = m => s ? ((s.also || []).includes(m.name) || (!s.monster || [].concat(s.monster).includes(m.name)) && (!f.type || new RegExp(f.type, 'i').test(m.type)) && window.Build.crNum(m.cr) <= max && !(f.not || []).some(x => new RegExp(x, 'i').test(m.type)))
      : kind !== 'wild' || (/beast/i.test(m.type) && window.Build.crNum(m.cr) <= max && (T.level(c) >= 8 || !(m.speed || {}).fly));
    const xs = Object.entries(MONSTERS).filter(([, m]) => fits(m)
      && (!q || m.name.toLowerCase().includes(q) || String(m.type).toLowerCase().includes(q))).sort((a, b) => window.Build.crNum(b[1].cr) - window.Build.crNum(a[1].cr) || a[1].name.localeCompare(b[1].name)).slice(0, 60);
    if (s && kind === 'companion' && !q && xs.length === 1) return pickCreature(xs[0][0]);   // only one creature fits the spell: no need to ask
    $('dlgBody').innerHTML = `<h2>${s ? esc(s.spell) : kind === 'wild' ? 'Wild Shape' : 'Add a companion'}</h2>
      <p class="muted small">${s ? `${kind === 'wild' ? 'The form: you gain Temporary HP equal to its HP.' : `It joins the party${s.count > 1 ? ` (${s.count} of them)` : ''} with its own sheet.`}${s.conc ? ' It ends with your Concentration.' : ''}${max < 99 ? ` CR ${max} or lower.` : ''}` : kind === 'wild' ? `A Beast of CR ${max < 1 ? '1/' + 1 / max : max} or lower${T.level(c) < 8 ? ' without a fly Speed' : ''}. You keep your HP, INT, WIS, CHA and proficiencies, and gain ${T.level(c)} Temporary HP. It spends a Wild Shape use.` : 'Any creature, at its stat block: a familiar, a steed, a summon. It joins the party with its own sheet.'}</p>
      <input id="crQ2" placeholder="Search creatures" value="${esc(pickFor.q)}" aria-label="Search creatures">
      ${xs.map(([k, m]) => `<button class="pickcard" data-act="creaturePick" data-k="${esc(k)}"><b>${esc(m.name)}</b><span>CR ${esc(m.cr)} · ${esc(m.size)} ${esc(m.type)} · AC ${m.ac} · ${m.hp} HP</span></button>`).join('') || '<p class="muted">No creature fits.</p>'}
      <div class="row end"><button class="ghost" data-act="close">Cancel</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  function pickCreature(key) {
    const c = C();
    const s = pickFor.s;
    if (s && pickFor.kind === 'wild') {   // a spell's form (Polymorph, Shapechange): no Wild Shape use; Temporary HP = the form's HP
      const f = window.Build.wildShape(key, c); f.tempHp = String(Math.max(+c.tempHp || 0, MONSTERS[key].hp)); f.form.spell = s.spell;
      S.roster.push({ char: f, riders: JSON.parse(JSON.stringify(HERO().riders)), formOf: hid(c), conc: s.conc }); S.active = S.roster.length - 1;
      log(`<b>${esc(c.name)}</b> takes the shape of a <b>${esc(MONSTERS[key].name)}</b> (${esc(s.spell)}, ${f.tempHp} Temporary HP).`);
    } else if (s) { let more = ''; const sb = summonBoosts(c, s, MONSTERS[key]), cnt = Math.max(s.count || 1, ...sb.map(([b]) => +b.count || 0));   // count: Splintered Summons' two
      for (let i = 0; i < cnt; i++) { const f = window.Build.sidekick(key, { any: true, cls: 'Companion', level: 1, by: c, slot: s.slot, lvCls: s.level }); f.summonedBy = s.spell; more = boostCreature(c, s, f, MONSTERS[key]); S.roster.push({ char: f, riders: [], conc: s.conc }); (f.sidekick.riders || []).forEach(r => S.roster[S.roster.length - 1].riders.push(Object.assign({ id: uid() }, JSON.parse(JSON.stringify(r))))); }
      log(`<b>${esc(MONSTERS[key].name)}</b>${cnt > 1 ? ` x${cnt}` : ''} joins the party (${esc(s.spell)}).${esc(more)}`);
      sb.forEach(([b]) => { if (b.whenOn) c.fxOn = (c.fxOn || []).filter(x => x !== b.whenOn); });   // a switch that readies one summon is spent by it
    } else if (pickFor.kind === 'wild') {
      const t = tracked(c, 'Wild Shape'); if (t && left(t) < 1) return toast('No Wild Shape uses left.');
      if (t) t.used = (+t.used || 0) + 1;
      const f = window.Build.wildShape(key, c); f.trackers = f.trackers.filter(x => !(+x.max > 0)).concat(JSON.parse(JSON.stringify((c.trackers || []).filter(x => +x.max > 0))));
      S.roster.push({ char: f, riders: JSON.parse(JSON.stringify(HERO().riders)), formOf: hid(c) }); S.active = S.roster.length - 1;
      log(`<b>${esc(c.name)}</b> takes the shape of a <b>${esc(MONSTERS[key].name)}</b> (${f.tempHp} Temporary HP, AC ${f.ac}).`);
    } else { const f = window.Build.sidekick(key, { any: true, cls: 'Companion', level: 1 }); S.roster.push({ char: f, riders: [] }); S.active = S.roster.length - 1; (f.sidekick.riders || []).forEach(addRider); log(`<b>${esc(f.name)}</b> joins the party.`); }
    $('dlg').close(); S.tab = 'fight'; render();
  }
  // Leaving a Wild Shape form: HP, Temporary HP, uses spent and conditions go back to the druid.
  function leaveForm() {
    const h = HERO(), d = S.roster.find(r => r.char.id === h.formOf) || S.roster[h.formOf]; if (!d)   // (a form taken before ids: its place in the list)
      { S.roster.splice(S.active, 1); S.active = 0; return; }
    const f = h.char, D = d.char; D.hp = f.hp; D.tempHp = f.tempHp; D.conditions = f.conditions; D.condFx = f.condFx; D.deathSaves = f.deathSaves; D.spellSlots = f.spellSlots || D.spellSlots; D.concentrating = f.concentrating;
    (D.trackers || []).forEach(t => { const x = (f.trackers || []).find(y => y.name === t.name && +y.max > 0); if (x) t.used = x.used; });
    S.roster.splice(S.active, 1); S.active = S.roster.indexOf(d); log(`<b>${esc(D.name)}</b> leaves the Wild Shape form.`);
  }

  // ---------- rider dialog ----------
  function openRider() {
    $('dlgBody').innerHTML = `<h2>Add a situational feature</h2>
      <p class="muted small">Pick a ready-made one, or build your own: a question to ask on a hit, what it adds, and how often it works.</p>
      <div class="chips">${T.RIDER_PRESETS.map((p, i) => `<button class="chip" data-act="riderPreset" data-i="${i}">${esc(p.name)}</button>`).join('')}</div>
      <h3>Custom</h3>
      <label>Name<input id="rd-name" placeholder="e.g. Savage Strike"></label>
      <label>Ask on a hit<input id="rd-ask" placeholder="e.g. Did you move 10 ft first?"></label>
      <div class="grid2"><label>Works with<select id="rd-to"><option value="melee">Melee</option><option value="ranged">Ranged</option><option value="any">Any weapon</option><option value="spell">Spells</option><option value="all">Weapons and spells</option></select></label>
      <label>How often<select id="rd-limit"><option value="turn">Once a turn</option><option value="short">Once per Short Rest</option><option value="long">Once per Long Rest</option><option value="none">No limit</option></select></label></div>
      <label>Uses per Long Rest (optional, on top of "how often")<input id="rd-pool" type="number" min="0" placeholder="e.g. 6"></label>
      <label>Extra damage dice (optional)<input id="rd-dice" placeholder="1d8, 2d6, PB, HALFLVLd6"></label>
      <label>Other effect (optional)<input id="rd-note" placeholder="e.g. Push 10 ft"></label>
      <div class="row end gap"><button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="riderSave">Add</button></div>`;
    $('dlg').showModal();
  }
  function addHero(sheet, riders) {
    const blank = S.roster.length === 1 && !C().name && !C().className;   // the empty starter sheet makes way
    const h = { char: { ...blankChar(), ...sheet }, riders: [] };
    if (blank) S.roster[0] = h; else S.roster.push(h);
    S.active = S.roster.indexOf(h); (riders || []).forEach(addRider);
    S.tab = 'fight'; toast(`<b>${esc(sheet.name || 'Your hero')}</b> is ready.`); render();
  }
  // After a level-up: the build's riders again. New ones are added; ones it made before get their new dice (yours are left alone).
  function syncRiders(list) {
    (list || []).forEach(r => { const had = HERO().riders.find(x => x.name === r.name); if (!had) addRider(r); else if (had.auto) Object.assign(had, JSON.parse(JSON.stringify(r))); });
  }
  const addRider = r => { HERO().riders.push({ id: uid(), used: false, ...JSON.parse(JSON.stringify(r)) }); };

  // ---------- import / export ----------
  const SOLO_KEY = 'mobileTracker.solo';
  const download = (data, name) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  function importSave(file) {
    const rd = new FileReader();
    rd.onload = () => {
      let d; try { d = T.readSave(JSON.parse(rd.result)); } catch (e) { d = null; }
      if (!d) return toast('That file is not a character or campaign save.');
      if (d.kind === 'bad') return toast(`That campaign file can't be loaded: ${esc(d.why)}. Nothing on this phone was changed.`);
      if (d.kind === 'campaign') {
        const have = E.content.packs().map(p => p.name), missing = d.packs.filter(n => !have.includes(n));
        if (!confirm(`Load this campaign? It replaces every hero, enemy, the journal and the Solo state on this phone. Back up first if you want to keep them.${missing.length ? `\n\nIt was saved with content packs that are not loaded here: ${missing.join(', ')}. Its heroes keep their sheets, but what those packs add will not work until you load them.` : ''}`)) return;
        // both records or neither: if the second does not fit, the first goes back as it was
        const was = [KEY, SOLO_KEY, JKEY].map(k => localStorage.getItem(k)), back = () => [KEY, SOLO_KEY, JKEY].forEach((k, i) => { try { if (was[i] == null) localStorage.removeItem(k); else localStorage.setItem(k, was[i]); } catch (e) { /* the old value fitted before */ } });
        try { localStorage.removeItem(JKEY); localStorage.setItem(KEY, JSON.stringify(d.tracker)); /* the file's journal is inside d.tracker: load() takes it from there */ if (d.solo) localStorage.setItem(SOLO_KEY, JSON.stringify(d.solo)); else localStorage.removeItem(SOLO_KEY); }
        catch (e) { back(); return toast('Could not load: storage is full. Nothing on this phone was changed.'); }
        return location.reload();   // every module (the Solo engine too) starts again from the loaded state
      }
      addHero(d.char, []);
      if (d.riders) HERO().riders = d.riders;
      else {
        const names = (d.char.trackers || []).map(t => String(t.name).toLowerCase());
        T.RIDER_PRESETS.forEach(p => { if (names.some(n => n.includes(p.name.toLowerCase())) && !HERO().riders.some(r => r.name === p.name)) addRider(p); });
      }
      toast(`Loaded <b>${esc(HERO().char.name || 'hero')}</b>.`); render();
    };
    rd.readAsText(file);
  }
  const exportSave = () => download({ char: HERO().char, riders: HERO().riders }, `${(C().name || 'hero').replace(/\W+/g, '_')}.json`);
  // Start over: wipe what this device has saved. Behind a dialog with a backup button and a box to tick, since nothing brings it back.
  function openReset() {
    $('dlgBody').innerHTML = `<h2>Start over</h2>
      <p>This deletes everything saved on this device: every hero and sidekick, the enemies, the journal and its clock, and the Solo page's threads and your own tables. <b>It cannot be undone</b>, and Undo will not bring it back.</p>
      <button class="wide" data-act="backup">Back up the campaign first</button>
      <label class="small"><input type="checkbox" id="resetPacks"> Also remove the content packs I installed</label>
      <label class="small"><input type="checkbox" id="resetSure"> I understand this cannot be undone</label>
      <div class="row gap"><button class="ghost" data-act="close">Cancel</button><button class="danger" id="resetGo" data-act="resetAll" disabled>Delete everything</button></div>`;
    $('dlg').showModal();
  }
  function resetAll() {
    if (!$('resetSure').checked) return;
    const packs = $('resetPacks').checked, go = () => location.reload();
    [KEY, SOLO_KEY, JKEY].concat(packs ? ['srd.contentPacks', 'soloDndPacksOn'] : []).forEach(k => localStorage.removeItem(k));
    if (packs) { const r = indexedDB.deleteDatabase('trackerPacks'); r.onsuccess = r.onerror = r.onblocked = go; } else go();   // the reload starts from nothing
  }
  function exportCampaign() {
    let solo = null; try { solo = JSON.parse(localStorage.getItem(SOLO_KEY)); } catch (e) { /* none yet */ }
    download(T.campaignFile(S, solo, E.content.packs().map(p => p.name)), `${(S.journal.name || 'Campaign').replace(/[\\/:*?"<>|]/g, '_')} ${new Date().toISOString().slice(0, 10)}.json`);
  }

  // Hit Point Dice: the pool from the class levels, c.hdUsed = { 8: 2 } spent of each size
  const hdPool = c => T.hitDice(P(c).classes, n => (CLASSES[n] || {}).hitDie, parseInt(String(c.hitDice).slice(1), 10) || 8)
    .map(x => Object.assign(x, { left: Math.max(0, x.max - (+(c.hdUsed || {})[x.die] || 0)) }));
  function spendHitDie(die) {
    const c = C(), x = hdPool(c).find(y => y.die === die), con = P(c).mods.con;
    if (!x || !x.left) return toast(`No d${die} Hit Dice left.`);
    if (+c.hp < 1) return toast('You need at least 1 HP to spend Hit Dice.');
    let r;
    if (!auto()) { const v = askDice(`Hit Die: roll 1d${die}${con ? T.sign(con) : ''}.`); if (v == null) return; r = { total: v, text: 'your dice' }; }
    c.hdUsed = Object.assign({}, c.hdUsed, { [die]: x.max - x.left + 1 });
    r = r || (P(c).of('hdMax').length ? { total: die + con, text: `d${die} at its maximum (${P(c).of('hdMax')[0].src || 'feature'})${con ? ' ' + T.sign(con) : ''}` } : T.hdFloor(heroicDie(c, T.roll(`1d${die}${con ? T.sign(con) : ''}`), 'Hit Die'), P(c).of('dieFloor'))); const n = Math.max(1, r.total);
    HS.heal(c, P(c), n); log(`Hit Die: heal <b>${n}</b> <span class="muted">(${esc(r.text)})</span> → ${c.hp}/${HS.maxHp(c, P(c))} HP`);
  }
  // Items that regain charges "at dawn" (recharge 'dawn', none given, or dice): the Dawn button, not every Long Rest.
  const atDawn = rc => !rc || rc === 'dawn' || /\d*d\d/.test(rc);
  function dawn() {
    const J = S.journal;
    if (J.dawnDay === J.day && !confirm(`Dawn was already marked on day ${J.day}. Recharge the items again?`)) return;
    J.dawnDay = J.day;
    S.roster.forEach(({ char: c }) => (c.inventory || []).forEach(it => { const rc = (itemDef(it) || {}).recharge;   // "regains 1d6+1 charges at dawn" is rolled; the rest come back in full
      if (rc && /\d*d\d/.test(rc) && +it.used) { const r = T.roll(rc), was = +it.used; it.used = Math.max(0, was - r.total); log(`${esc(it.name)} regains ${was - it.used} charges <span class="muted">(${esc(r.text)})</span>.`); }
      else if (atDawn(rc)) it.used = 0;
      if (it.optUsed) { const os = (itemDef(it) || {}).options || []; Object.keys(it.optUsed).forEach(n => { if (atDawn((os.find(o => o.name === n) || {}).recharge)) delete it.optUsed[n]; }); } }));
    log('<b>Dawn.</b> The party\'s items that recharge at dawn are back.'); toast('Dawn: items recharged.');
  }

  // The one campaign clock (the journal's day, plus an hour). hours: a number, or 'morning' for the next 8:00.
  // Who eats and drinks each day: the number you set, else everyone in the party but a Wild Shape form (its druid is counted)
  const mouthsAuto = () => S.roster.filter(h => h.formOf == null).length, mouths = () => { const v = (S.supplies || {}).heads; return v === '' || v == null ? mouthsAuto() : +v; };
  function pass(hours) {
    const J = S.journal, was = J.day, wasH = J.hour ?? 8;
    Object.assign(J, hours === 'morning' ? T.clockMorning(J) : T.clockAdd(J, hours));
    ageFx(((J.day - was) * 24 + (J.hour ?? 8) - wasH) * 600);
    for (let day = was + 1; day <= J.day; day++) {
      jShown = day; log(`📅 <b>Day ${day} begins.</b>`);
      const sup = S.supplies || {}, heads = mouths(), r = T.eatDay(sup, heads), went = [r.short.food && `${r.short.food} without food (Half rations or Starving)`, r.short.water && `${r.short.water} without water (No water today)`].filter(Boolean);
      if (r.food != null) sup.food = r.food; if (r.water != null) sup.water = r.water;
      if (went.length) log(`🍞 <b>Supplies ran short yesterday</b>: ${went.join(', ')}. Use the Hazards card on the Solo page for whoever went without.`);
      else if ([r.food, r.water].some(n => n != null && n <= heads)) log(`🍞 Supplies are low: ${[r.food != null && `${r.food} food`, r.water != null && `${r.water} water`].filter(Boolean).join(', ')} left.`);
    }
  }
  // Treasure from the Solo page goes to the hero on screen: gold, and the named items into the inventory.
  function give(gp, names) {
    const c = C(); (c.currency = c.currency || {}).gp = (+c.currency.gp || 0) + gp;
    names.forEach(n => (c.inventory = c.inventory || []).push({ id: uid(), name: n, qty: 1 }));
    log(`💰 <b>${esc(c.name || 'Hero')}</b> takes ${gp.toLocaleString('en-US')} GP${names.length ? ' and ' + names.map(esc).join(', ') : ''}. Now ${c.currency.gp.toLocaleString('en-US')} GP.`); save(); render();
  }
  // The whole party rests at once (a night's camp on the Solo page). The night's hours are already on the clock.
  // The clock in hours since day 0, and how long a hero must still wait for a Long Rest (16 hours after the last one ended).
  const clockNow = () => S.journal.day * 24 + (S.journal.hour ?? 8);
  const lrWait = c => (c.lrEnd == null ? 0 : Math.max(0, 16 - (clockNow() - c.lrEnd)));
  const lrAsk = cs => { const w = cs.filter(c => lrWait(c) > 0); return !w.length || confirm(`${w.map(c => `${c.name || 'Hero'} finished a Long Rest ${clockNow() - c.lrEnd} hours ago`).join('; ')}. The rules ask for 16 hours before the next one. Rest anyway?`); };
  function restParty(kind) {
    const a = S.active, up = S.roster.map(h => h.char).filter(c => +c.hp >= 1); if (kind === 'long' && !lrAsk(up)) return;
    S.roster.forEach((h, i) => { S.active = i; rest(kind, true); }); S.active = a; save(); render();
  }
  // party: the night's hours are already on the clock (a camp), and the 16-hour question has been asked
  function rest(kind, party) {
    const c = C();
    if (+c.hp < 1) return toast(`You need at least 1 HP to take a ${kind === 'long' ? 'Long' : 'Short'} Rest.`);
    if (kind === 'long' && !party && !lrAsk([c])) return;
    (c.trackers || []).forEach(t => {
      if (t.recharge === 'empty') { if (kind === 'long') t.used = +t.max || 0; }   // a pool you fill during play: a Long Rest empties it
      else if (kind === 'long' || t.recharge === 'short') t.used = 0;
      else if (t.recharge === 'shortOne') t.used = Math.max(0, (+t.used || 0) - 1);
    });
    if (c.pactMagic) Object.values(c.spellSlots || {}).forEach(s => { s.used = 0; });
    if (kind === 'long') {
      c.hp = HS.maxHp(c, P(c)); c.tempHp = 0; c.deathSaves = { successes: 0, failures: 0 }; c.hdUsed = {};
      if (+c.exhaustion > exhHeld(c)) c.exhaustion = +c.exhaustion - 1;   // not a level held by thirst, hunger or no air
      (c.spells || []).forEach(x => { if (x.free) x.free.used = 0; });
      Object.values(c.spellSlots || {}).forEach(s => { s.used = 0; if (s.extra) { s.max -= s.extra; s.extra = 0; } });   // slots made with Font of Magic vanish
    }
    const mins = kind === 'long' ? (+c.lrHours || 8) * 60 : 60; if (kind === 'long') delete c.lrHours;   // lrLeft: an interrupted Long Rest picked up again
    // The rest takes its time once for the party: a hero who rests right after another joins that rest, and the clock stays.
    // The same hero resting again is a new rest, so the same benefits never come twice at one hour.
    { const J = S.journal, at = () => `${kind}:${J.day}:${J.hour}`; if (!party && (J.restEnd !== at() || c.restAt === at())) pass(mins / 60); J.restEnd = c.restAt = at(); }
    if (kind === 'long') c.lrEnd = clockNow();
    c.fxOn = [];   // what ran out during the rest ended as the clock moved (ageFx)
    if (kind === 'long' && !P(c).has('Trance')) endConcentration(c, 'asleep: an Unconscious creature can\'t concentrate');
    (c.inventory || []).forEach(it => { const rc = (itemDef(it) || {}).recharge;
      if (rc === 'short' || (kind === 'long' && rc === 'long')) it.used = 0;
      if (it.optUsed) { const os = (itemDef(it) || {}).options || []; Object.keys(it.optUsed).forEach(n => { const orc = (os.find(o => o.name === n) || {}).recharge; if (orc === 'short' || (kind === 'long' && orc === 'long')) delete it.optUsed[n]; }); } });   // an option's own uses
    T.resetRiders(HERO().riders, kind);
    if (kind === 'long') { delete c.overUses; delete c.giftUsed; }
    if (kind === 'long' && c.locks) Object.keys(c.locks).forEach(n => { c.locks[n]--; const t = tracked(c, n); if (c.locks[n] > 0) { if (t) t.used = +t.max; } else delete c.locks[n]; });   // Greater Divine Intervention's 2d4 Long Rests
    const gone = x => x.temp === 'short' || (kind === 'long' && x.temp === 'long');   // what a feature made lasts until a rest (use.weapon / use.item until)
    if ((c.inventory || []).some(gone) || (c.weapons || []).some(gone)) { c.inventory = (c.inventory || []).filter(x => !gone(x)); c.weapons = (c.weapons || []).filter(x => !gone(x)); }
    S.enemies.forEach(e => { if (kind === 'long') { e.uses = {}; e.legendUsed = 0; } else Object.keys(e.uses || {}).forEach(k => { const x = /^(\w+?)(\d+)$/.exec(k), a = x && (monOf(e) || {})[x[1]] && monOf(e)[x[1]][+x[2]]; if (a && (T.foeLimit(a) || {}).per === 'rest') e.uses[k] = 0; }); });
    const notes = HS.onRest(c, P(c), env(), kind);
    log(`<b>${kind === 'long' ? 'Long' : 'Short'} rest.</b>${kind === 'short' ? ' Spend Hit Dice to heal.' : ` Hit Dice are back. Tap Dawn when dawn comes for items that recharge then.${exhHeld(c) ? ` ${exhHeld(c)} Exhaustion stays until ${esc(c.name || 'the hero')} has eaten, drunk or breathed again.` : ''}`}${noteHtml(notes)}`);
    toast(`${kind === 'long' ? 'Long' : 'Short'} rest done.`);
  }

  // ---------- enemies: limited uses, the damage they take, their turn ----------
  const monOf = e => e && e.key && T.markIfs(MONSTERS[e.key]);
  const SECS = { traits: 'Traits', actions: 'Actions', bonusActions: 'Bonus actions', reactions: 'Reactions', legendaryActions: 'Legendary actions' };
  const hasTrait = (m, n) => !!(m && (m.traits || []).find(t => t.name.toLowerCase().startsWith(n.toLowerCase())));
  const attackish = a => a.toHit != null || !!a.save || !!(a.damage && a.damage.length);
  const castKey = (k, g, spell) => `${k}g${g}:${spell}`;   // "2/Day Each": each spell of the group has its own uses
  const foeSpent = (e, a, k) => { const l = T.foeLimit(a); return !!l && foeUsed(e, k) >= l.n; };   // a recharge not back yet, a daily use gone
  const foeUsed = (e, k) => +((e.uses || {})[k]) || 0;
  const foeSpend = (e, k, n = 1) => { e.uses = e.uses || {}; e.uses[k] = foeUsed(e, k) + n; };
  const legendLeft = e => { const m = monOf(e); return m && m.legendaryUses ? +m.legendaryUses - (+e.legendUsed || 0) : 0; };
  const lrKey = e => { const m = monOf(e), i = m ? (m.traits || []).findIndex(t => /^Legendary Resistance/.test(t.name)) : -1; return i < 0 ? null : 'traits' + i; };
  const lrLeft = e => { const k = lrKey(e); return k ? T.foeLimit(monOf(e).traits[+k.slice(6)]).n - foeUsed(e, k) : 0; };
  const foeDef = e => { const m = monOf(e) || e; if (A && A.pierce) return { resist: [], immune: [], vuln: m.vuln || [] };   // maxDie pierce: the hit ignores Resistance and Immunity
    return { resist: [].concat(m.resist || [], (e.conditions || {}).petrified ? ['all'] : [], S.water ? ['fire'] : []).filter(t => !P(C()).ignoreResist.includes(String(t).toLowerCase())), immune: m.immune || [], vuln: m.vuln || [] }; };
  const heroDef = c => { const p = P(c); return { resist: [].concat(p.resist || [], c.resist || []), immune: [].concat(p.immune || [], c.immune || []), vuln: c.vuln || [] }; };
  const defenses0 = d => d.resist.length || d.immune.length || d.vuln.length;
  const heroCondImmune = c => [].concat(P(c).condImmune || [], c.condImmune || [], auraOf(c).condImmune, (c.conditions || {}).petrified ? ['poisoned'] : []).map(x => String(x).toLowerCase());
  const avgOf = dice => String(dice || '').replace(/\s/g, '').split(/(?=[+-])/).reduce((n, t) => { const x = /^([+-]?)(\d*)d(\d+)$/.exec(t); return n + (x ? (x[1] === '-' ? -1 : 1) * (+x[2] || 1) * (+x[3] + 1) / 2 : +t || 0); }, 0);
  // Damage on an enemy, part by part: its resistances, an absorption trait (that type heals it), then Undead Fortitude at 0 HP.
  function damageFoe(e, parts, o = {}) {
    const m = monOf(e), adj = T.adjustDamage(foeDef(e), parts), notes = adj.notes.map(n => `${e.name} ${n}`);
    let heal = 0;
    ((m && m.traits) || []).forEach(t => { const x = /^(\w+) Absorption/i.exec(t.name); if (!x) return; const ty = x[1].toLowerCase();
      adj.parts.forEach(q => { if (q.type === ty && q.amount) { heal += q.amount; notes.push(`${t.name}: the ${ty} damage heals it`); q.amount = 0; } }); });
    const total = adj.parts.reduce((n, x) => n + x.amount, 0), was = +e.hp;
    T.applyDamage(e, total); if (heal) T.applyHeal(e, heal);
    if (S.combat && mindsOn() && total) MI().hurt(mindView(e), total, +e.hp <= 0);
    // Regeneration stops for a turn after some damage types ("If the troll takes Acid or Fire damage, ...")
    const rg = m && (m.traits || []).find(t => /^Regeneration/.test(t.name)), stop = rg && /takes ([\w ,]+?) damage/i.exec(rg.text);
    if (stop && adj.parts.some(q => q.amount && q.type && new RegExp(`\\b${q.type}\\b`, 'i').test(stop[1]))) e.noRegen = true;
    if (was > 0 && +e.hp === 0 && hasTrait(m, 'Undead Fortitude') && !o.crit && !adj.parts.some(q => q.type === 'radiant' && q.amount)) {
      const dc = 5 + total, bonus = (m.saves || {}).con != null ? +m.saves.con : T.mod(m.abilities.con);
      if (auto()) { const r = T.rollD20(bonus); if (r.total >= dc) e.hp = 1; notes.push(`Undead Fortitude: CON save ${r.total} vs DC ${dc}, ${r.total >= dc ? 'it stays up with 1 HP' : 'it falls'}`); }
      else notes.push(`Undead Fortitude: roll its CON save (d20 ${T.sign(bonus)}) vs DC ${dc}. If it succeeds, Heal it 1.`);
    }
    // Relentless and the like: no save, it stays up at 1 HP (if the damage is small enough), once per its recharge
    if (was > 0 && +e.hp === 0) ((m && m.traits) || []).forEach((t, i) => { const u = T.foeStayUp(t), k = 'traits' + i;
      if (!u || +e.hp > 0 || total > u.most || foeSpent(e, t, k)) return; e.hp = 1; if (T.foeLimit(t)) foeSpend(e, k); notes.push(`${e.name} ${t.name}: drops to 1 HP instead`); });
    return { total, notes };
  }
  // A condition lands on an enemy unless its stat block is immune to it.
  // src: what holds it (a spell, a grapple). Several sources can hold one condition; it goes when the last one ends (T.condAdd).
  function foeCondition(e, text, src) {
    const m = monOf(e), out = [];
    T.CONDITIONS.filter(k => new RegExp(`\\b${k}\\b`, 'i').test(text || '')).forEach(k => {
      if (m && (m.conditionImmune || []).some(x => String(x).toLowerCase() === k)) out.push(`${e.name} is immune to ${k}`);
      else { T.condDrop(e, x => x.k === k && x.src === (src || '')); T.condAdd(e, { k, src }); out.push(`${e.name} is ${k}`); } });
    return out;
  }
  // Legendary Resistance: Auto spends it on a failed save when the spell would land a condition or take a quarter of its HP.
  function legendaryResist(t, n) {
    if (!t || !lrLeft(t) || !auto()) return false;
    if (!((A.def && A.def.condition) || n.parts.reduce((s, x) => s + avgOf(x.dice), 0) >= +t.hp / 4)) return false;
    foeSpend(t, lrKey(t)); return true;
  }
  // "Start of its turn": legendary actions back, recharge rolls, Regeneration.
  // ---------- monster minds (engine/solo.js): S.minds 'off' | 'suggest' (a button on its card) | 'auto' (suggested as its turn starts) ----------
  const mindsOn = () => (S.minds || 'suggest') !== 'off', MI = () => window.SoloUI.minds;
  // e.script, the adventure's word on this creature: 'fearless' (never flees or surrenders) or 'scripted' (no intention, no suggestions). It wins over the dice.
  const mindView = e => { const m = monOf(e) || {}; return { id: e.id, name: e.name, hp: +e.hp, maxHp: +e.maxHp, cr: m.cr, type: m.type, abilities: m.abilities, fearless: e.script === 'fearless' }; };
  const INTENTS = { attack: 'Attacks', enraged: 'Fights to the death', territorial: 'Defends its ground', capture: 'Wants you alive', stalk: 'Stalks the weakest', ranged: 'Harasses from range', curious: 'Curious, keeps away', flee: 'Flees' };
  function mindRow(e) {
    if (!mindsOn()) return '';
    const md = S.combat && e.script !== 'scripted' && MI().mind(e.id), mine = S.combat && S.combat.cur === 'e' + e.id;
    return `<label class="small">Adventure says <select data-act="foeScript" data-id="${e.id}"><option value="">nothing: the dice decide</option><option value="fearless"${e.script === 'fearless' ? ' selected' : ''}>it fights to the death</option><option value="scripted"${e.script === 'scripted' ? ' selected' : ''}>what it does: no suggestions</option></select></label>
      ${md ? `<label class="small" title="${esc(md.text)}">💭 Intention <select data-act="foeIntent" data-id="${e.id}">${Object.entries(INTENTS).map(([k, l]) => `<option value="${k}"${md.tag === k ? ' selected' : ''}>${l}</option>`).join('')}${INTENTS[md.tag] ? '' : `<option selected>${esc(md.tag)}</option>`}</select></label>` : ''}
      ${e.ask ? `<p class="instr">💭 ${esc(e.name)} wants to ${e.ask === 'fled' ? 'flee' : 'surrender'}. <button class="small" data-act="foeAsk" data-id="${e.id}" data-v="yes">Accept</button> <button class="small ghost" data-act="foeAsk" data-id="${e.id}" data-v="no">It fights on</button></p>` : md && mine ? `<button class="small" data-act="foeSuggest" data-id="${e.id}">Suggest action</button>` : ''}`;
  }
  // What it does this turn: attack (which, at whom), Dodge, hold, flee or surrender. Fleeing and surrendering take it out of the fight.
  function suggest(e) {
    if (e.script === 'scripted') return;
    const m = monOf(e) || {}, atks = (m.actions || []).filter((a, i) => a.name !== 'Multiattack' && attackish(a) && !foeSpent(e, a, 'actions' + i));   // what it can use now
    const heroes = S.roster.map((h, i) => ({ id: i, name: h.char.name || 'Hero', hp: +h.char.hp, maxHp: HS.maxHp(h.char, P(h.char)) }));
    const plan = MI().turn(mindView(e), { hp: +e.hp, maxHp: +e.maxHp, humanoid: /humanoid/i.test(m.type || ''), allies: S.enemies.filter(x => x !== e && x.hp > 0 && !x.out).length, targets: heroes, fearless: e.script === 'fearless',
      attacks: atks.map(a => ({ name: a.name, avg: (a.damage || []).reduce((n, d) => n + (+d.avg || 0), 0), ranged: a.kind === 'ranged', recharge: !!(T.foeLimit(a) || {}).min })) });
    const weak = heroes.filter(h => h.hp > 0).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
    const lean = T.leaning(plan, (atks[plan.attackIndex || 0] || {}).kind === 'ranged', weak && weak.name);
    // a broken morale is a question, not a fact: the player (or the adventure) may rule that it fights on
    if (plan.action === 'flee' || plan.action === 'surrender') { e.ask = plan.action === 'flee' ? 'fled' : 'surrendered'; return toast(`💭 <b>${esc(e.name)}</b>: ${esc(lean)} Accept it or rule that it fights on, on its card.`); }
    const msg = `💭 <b>${esc(e.name)}</b>: ${esc(lean)} <span class="muted small">Which attack, at whom and from where is yours to decide.</span>`;
    log(msg); toast(msg);
  }
  function foeTurn(e) {
    const m = monOf(e); if (!m) return; const out = [];
    if (m.legendaryUses) { e.legendUsed = 0; out.push(`Legendary actions back to ${m.legendaryUses}`); }
    Object.keys(SECS).forEach(sec => (m[sec] || []).forEach((a, i) => { const l = T.foeLimit(a), k = sec + i;
      if (!l || l.per !== 'recharge' || !foeUsed(e, k)) return;
      if (auto()) { const d = T.roll('1d6').total; if (d >= l.min) e.uses[k] = 0; out.push(`${a.name}: d6 ${d}, ${d >= l.min ? 'recharged' : 'not yet'}`); }
      else out.push(`${a.name}: roll a d6, ${l.min}–6 recharges it (tap ↻ on its card)`); }));
    const rg = (m.traits || []).find(t => /^Regeneration/.test(t.name)), n = rg && +((/regains (\d+) (?:Hit Points|HP)\b/i.exec(rg.text) || [])[1]);
    if (n && +e.hp > 0) { if (e.noRegen) out.push(`${rg.name}: not this turn`); else { T.applyHeal(e, n); out.push(`${rg.name}: +${n} HP → ${e.hp}/${e.maxHp}`); } }
    e.noRegen = false;
    out.push(...turnTraits(e, false));
    const msg = `<b>${esc(e.name)}</b>: start of its turn.${out.length ? '<br>' + out.map(esc).join('<br>') : ''}`; log(msg); toast(msg);
    if (S.minds === 'auto' && +e.hp > 0) suggest(e);
  }
  // Traits that act at the start of its own turn (Barbed Hide, Psychic Leech), or on a hero who starts or ends a turn near it
  // (Fear Aura, Stench): reminders, with the Roll button on its card when the stat block has the save or damage.
  const AURA = /\b(?:creature|enemy|target|Humanoid)\b[^.]*?\bstarts? (?:its|their) turn|\bends (?:its|their) turn within/i;
  const turnTraits = (e, hero) => e.hp > 0 ? ((monOf(e) || {}).traits || []).filter(t => !/^Regeneration/.test(t.name) && (hero ? AURA.test(t.text) : !AURA.test(t.text) && /\bstart of each of its turns|\bstarts its turn\b/i.test(t.text)))
    .map(t => `${hero ? `${e.name}: ` : ''}${t.name}${attackish(t) ? ' (Roll on its card)' : ''}: ${String(t.text).slice(0, 160)}${String(t.text).length > 160 ? '…' : ''}`) : [];
  // Initiative for the enemies: one roll per kind of monster, then the cards in order.
  // dis: the enemies are Surprised (Disadvantage on Initiative).
  function foeInit(dis) {
    const groups = {};
    S.enemies.filter(e => !e.object).forEach(e => { const k = e.key || e.name; (groups[k] = groups[k] || []).push(e); });
    const out = Object.values(groups).map(g => { const m = monOf(g[0]), b = m ? +m.initBonus || 0 : 0, r = T.rollD20(b, dis ? 'dis' : 'normal'); g.forEach(e => { e.init = r.total; }); return `${m ? m.name : g[0].name} ${r.total}`; });
    S.enemies.sort((x, y) => (+y.init || 0) - (+x.init || 0));
    const msg = `<b>Enemy initiative</b>${dis ? ' (Surprised: Disadvantage)' : ''}: ${esc(out.join(', '))}`; log(msg); toast(msg);
  }

  // ---------- combat: initiative, turn order, and each creature's action, Bonus Action, Reaction and movement ----------
  // S.combat { cur: the key of whoever's turn it is ('h0' a hero by roster place, 'e<id>' an enemy), start: S.round it began, fresh: no turn passed yet }.
  // A creature's x.init and x.econ (T.freshTurn) are kept on its sheet or card while the fight lasts.
  // Thief's Reflexes: a second turn in the first round, at the hero's Initiative - 10 (key 'h0x')
  const fighters = () => T.turnOrder(S.roster.map((h, i) => ({ k: 'h' + i, o: h.char, name: h.char.name || 'Hero', init: h.char.init, hero: true }))
    .concat(S.combat && S.round === S.combat.start ? S.roster.map((h, i) => (h.char.init != null && P(h.char).has("Thief's Reflexes") ? { k: 'h' + i + 'x', o: h.char, name: `${h.char.name || 'Hero'} (Thief's Reflexes)`, init: +h.char.init - 10, hero: true } : null)).filter(Boolean) : [])
    .concat(S.enemies.map(e => ({ k: 'e' + e.id, o: e, name: e.name, init: e.init }))));
  const keyOf = x => { const i = S.roster.findIndex(h => h.char === x); return i >= 0 ? 'h' + i : 'e' + x.id; };
  const byKey = k => (fighters().find(f => f.k === k) || {}).o;
  const turnOf = x => x.econ || (x.econ = T.freshTurn());
  const myTurn = x => !!S.combat && (S.combat.cur === keyOf(x) || S.combat.cur === keyOf(x) + 'x');
  // One spell slot per turn, anyone's turn: a hero's c.slotTurn is the turn (round and whose) on which they last spent a slot.
  const turnKey = () => `${S.round}:${S.combat.cur}`;
  // true when the rule forbids another slot now; every way of spending one asks here (the cast dialog, Divine Smite)
  const slotBlocked = c => !!S.combat && c.slotTurn === turnKey();
  const combatRound = () => S.round - S.combat.start + 1;
  const attacksOf = c => Math.max(+P(c).attacks || 1, (c.sidekick && +c.sidekick.multi) || 0);
  const isLight = w => (((F.WEAPONS || {})[w.name] || (F.WEAPONS || {})[w.base] || {}).props || []).includes('L');
  const speedOf = x => S.roster.some(h => h.char === x) ? parseInt(P(x).speed, 10) || 0 : +((monOf(x) || {}).speed || {}).walk || 30;
  const endsOnOf = (p, n) => (d => (d.toggle || {}).endsOn || d.endsOn)((p.list.find(e => e.name === n) || { def: {} }).def || {});
  // Pay a turn resource (kind: action, bonus, reaction, magic, attack; free or none costs nothing). Out of combat nothing is counted.
  // o: { dry (only check), light (a Light weapon) }. Says why and returns false when it can't.
  function payTurn(x, kind, what, o = {}) {
    if (!S.combat || !kind || kind === 'free') return true;
    const t = o.dry ? Object.assign({}, turnOf(x)) : turnOf(x), how = { mine: myTurn(x), conds: x.conditions, light: o.light };
    const r = kind === 'attack' ? T.spendAttack(t, attacksOf(x), how) : T.spendTurn(t, kind, how);
    if (!r.ok) toast(`<b>${esc(x.name || 'Hero')}</b> can't ${esc(what)}: ${esc(r.why)}. If something gives it another, tap it on the turn bar to free it.`);
    return r.ok;
  }
  // what a dialog spent, given back if it is closed before anything is rolled
  const ecSnap = x => S.combat ? { x, was: Object.assign({}, turnOf(x)) } : null;
  const castKind = d => !d ? 'action' : d.castTime === 'bonus' || smite(d) ? 'bonus' : d.castTime === 'reaction' ? 'reaction' : 'action';
  const SEC_ACT = { actions: 'action', bonusActions: 'bonus', reactions: 'reaction' };

  // surprise: who is Surprised as the fight starts, '' | 'party' | 'enemies'. 2024 rules (Rules Glossary, Surprise): a Surprised creature has
  // Disadvantage on its Initiative roll, and nothing more; Advantage (Feral Instinct...) cancels it out.
  let surprise = '';
  function startCombat() {
    S.combat = { cur: '', start: S.round, fresh: true, surprise };
    const lines = [], sp = surprise === 'party'; surprise = '';
    S.roster.forEach(({ char: x }) => {
      x.econ = T.freshTurn(); x.init = null; const p = P(x), cm = E.rules.d20Modifiers('initiative', heroLooks(x)), why = adv(p, 'initiative').concat(cm.adv), notes = HS.onInitiative(x, p, env());
      const down = sp || cm.dis.length, mode = why.length && !down ? 'adv' : down && !why.length ? 'dis' : 'normal', bonus = p.initBonus - cm.penalty;
      if (cm.dis.length) notes.unshift(`Disadvantage: ${cm.dis.join(', ')}`); if (cm.penalty) notes.unshift(`-${cm.penalty} from Exhaustion`);
      if (sp) notes.unshift(why.length ? `Surprised, but Advantage (${why.join(', ')}) cancels the Disadvantage` : 'Surprised: Disadvantage on Initiative');
      if (auto()) { const r0 = T.rollD20(bonus, mode), r = HS.onD20(x, p, env(), 'initiative', r0, {}); x.init = r.total;
        lines.push(`${esc(x.name || 'Hero')} <b>${r.total}</b> <span class="muted">(d20 ${r0.rolls.join('/')} ${T.sign(bonus)})</span>${noteHtml([r.note].concat(notes))}`); }
      else lines.push(`${esc(x.name || 'Hero')}: roll <b>${mode === 'normal' ? 'd20' : `2d20, keep ${mode === 'adv' ? 'higher' : 'lower'},`} ${T.sign(bonus)}</b> and type it in the turn order${noteHtml(notes)}`);
    });
    S.enemies.forEach(e => { e.econ = T.freshTurn(); e.init = null; });
    log(`<b>Combat starts.</b>${S.combat.surprise ? ` ${S.combat.surprise === 'party' ? 'The party is' : 'The enemies are'} Surprised (Disadvantage on Initiative).` : ''} Initiative:<br>${lines.join('<br>')}`);
    if (S.enemies.length) foeInit(S.combat.surprise === 'enemies');
    if (mindsOn() && S.enemies.length) MI().start(S.enemies.filter(e => e.hp > 0 && e.script !== 'scripted').map(mindView));
    const first = fighters().find(f => f.init != null && (f.hero || +f.o.hp > 0));
    if (first) beginTurn(first);
  }
  // The sources holding a hero's conditions: one compact pill each, ✕ to end it.
  const condPills = c => (c.condFx || []).length ? `<div class="chips cond-fx">${c.condFx.map(x => `<span class="pill">${esc(x.k)}${x.src ? ` · ${esc(x.src)}` : ''}${x.rounds ? ` · ${x.rounds} rnd` : ''}${x.dc ? ` · ${ABN[x.abil] || ''} DC ${x.dc}` : ''}${/(?:escape|Athletics) DC \d+/i.test(x.src) ? `<button class="small" data-act="condEscape" data-id="${x.id}">Escape (action)</button>` : ''}<button class="ghost small" data-act="condEnd" data-id="${x.id}" aria-label="End ${esc(x.k)}${x.src ? ' from ' + esc(x.src) : ''}">✕</button></span>`).join('')}</div>` : '';
  // End of a hero's turn: their save-ends conditions roll, timed ones count down.
  // A save the app rolls for a hero: their bonus, their features' Advantage, their conditions and Exhaustion. Returns the total.
  const autoSave = (ch, ab, dc, vs) => HS.save(ch, P(ch), env(), ab, dc, { vs: vs ? [vs] : [] }).total;   // -Infinity: a condition fails it outright
  function condEndOfTurn(ch) {
    return T.condTick(ch, (ab, dc, x) => auto() ? autoSave(ch, ab, dc, x.k) >= dc : null).map(n => `${esc(ch.name || 'Hero')}: ${esc(n)}`);
  }
  // c.exhFrom = { dehydration: n, malnutrition: n, suffocation: n }: the levels a rest can't take off. One number shows; this is the detail under it.
  const EXH_HELD = { dehydration: 'thirst', malnutrition: 'hunger', suffocation: 'no air' }, exhHeld = c => Object.values(c.exhFrom || {}).reduce((n, v) => n + v, 0);
  function addExh(c, d, why) {
    const was = +c.exhaustion || 0, n = Math.max(0, Math.min(6, was + d)); if (n === was) return; c.exhaustion = n;
    if (d > 0 && EXH_HELD[why]) (c.exhFrom = c.exhFrom || {})[why] = (c.exhFrom[why] || 0) + n - was;
    if (d < 0) { let over = Math.max(0, exhHeld(c) - n); Object.keys(c.exhFrom || {}).forEach(k => { const cut = Math.min(over, c.exhFrom[k]); c.exhFrom[k] -= cut; over -= cut; if (!c.exhFrom[k]) delete c.exhFrom[k]; }); }   // taken off by hand: the detail follows
    if (n === 6) { c.hp = 0; c.tempHp = 0; c.deathSaves = { successes: 0, failures: 3 }; endConcentration(c, 'death'); }
    log(`${esc(c.name || 'Hero')}: Exhaustion ${n}${why ? ` (${esc(why)})` : ''}${n === 6 ? ' — dies' : ''}.`);
  }
  // ---------- hazards (the Solo page): the Player's Handbook's five, on the hero on screen ----------
  const HAZARDS = { burning: 'Burning: 1d4 Fire damage at the start of each of your turns. An action to drop Prone and roll puts it out; so does being doused or submerged.',
    falling: 'Falling: 1d6 Bludgeoning damage for every 10 ft, at most 20d6, and you land Prone if you take any. Into water: a Reaction and a DC 15 Athletics or Acrobatics check halves it.',
    suffocation: 'Suffocation: you can hold your breath for 1 + your CON modifier minutes (at least 30 seconds). Out of breath, you gain 1 Exhaustion at the end of each of your turns; breathing again removes all of it.',
    dehydration: 'Dehydration: a Medium creature needs 1 gallon of water a day. On less than half, you gain 1 Exhaustion at the end of the day, and it stays until you drink the full amount.',
    malnutrition: 'Malnutrition: a Medium creature needs 1 lb of food a day. On half rations, a DC 10 CON save at the end of the day or 1 Exhaustion. After 5 days with no food: 1 Exhaustion, and 1 more each further day.' };
  function hazard(kind, o = {}) {
    const c = C(), p = P(c), who = esc(c.name || 'Hero'), hurt = (dice, type, label, half) => {
      let r;
      if (!auto()) { const v = askDice(`${label}: roll ${dice} ${type} damage${half ? ' (the app halves it)' : ''}.`); if (v == null) return; r = { total: v }; } else r = T.roll(dice);
      let amt = half ? Math.floor(r.total / 2) : r.total, sf = '';
      if (kind === 'falling' && p.has('Slow Fall') && payTurn(c, 'reaction', 'use Slow Fall')) { const k = 5 * (F.classLevelOf(p, 'Monk') || T.level(c)); sf = `Slow Fall (Reaction): ${Math.min(k, amt)} less`; amt = Math.max(0, amt - k); }   // Monk: 5 x Monk level less
      const d = HS.takeDamage(c, p, env(), [{ amount: amt, type }], {}); if (sf) d.notes = [sf].concat(d.notes || []);
      if (kind === 'falling' && d.total && !heroCondImmune(c).includes('prone')) (c.conditions = c.conditions || {}).prone = true;
      const m = `<b>${label}</b>: ${who} takes <b>${d.total}</b> ${type} damage <span class="muted">(${dice}${half ? ', halved' : ''})</span> → ${c.hp}/${HS.maxHp(c, p)} HP${kind === 'falling' && d.total ? ', Prone' : ''}${noteHtml(d.notes)}`; log(m); toast(m); if (d.total) concentrationSave(c, d.total); };
    if (kind === 'burning') hurt('1d4', 'fire', 'Burning');
    else if (kind === 'falling') { const n = Math.min(20, Math.floor((+o.feet || 0) / 10)); if (!n) return toast('A fall of less than 10 ft does no damage.'); hurt(`${n}d6`, 'bludgeoning', `Falls ${+o.feet} ft`, !!o.water); }
    else if (kind === 'malnutrition' && !o.starving) {
      if (!auto()) { d20Test('Half rations: CON save', saveOf(c, p, 'con'), adv(p, 'save_con'), 'save', { ability: 'con' }); R.dc = '10'; R.once = true; R.then = t => { if (t < 10) addExh(c, 1, 'malnutrition'); }; return renderRoll(); }
      const t = autoSave(c, 'con', 10), ok = t >= 10; log(`<b>Half rations</b>: ${who} CON save ${t} vs DC 10, ${ok ? 'fine today' : 'failed'}.`); if (!ok) addExh(c, 1, 'malnutrition'); }
    else addExh(c, 1, kind);
    render();
  }
  // ---------- traps (the Solo page): a check to find or disarm one, or the hero on screen springs it ----------
  function skillCheck(k, dc, label, o = {}) {   // o.adv / o.dis: a reason from outside the sheet (an NPC's attitude)
    const c = C(), p = P(c), adv = (...keys) => [...new Set(keys.flatMap(k => p.advFor(k)))].concat(o.adv || []);
    if (ABN[k]) d20Test(label || `${ABN[k]} check`, p.mods[k], adv('check_' + k), 'check', { ability: k });   // a plain ability check
    else d20Test(label || T.SKILL_NAMES[k], skillBonus(c, p, k), adv('skill_' + k, 'check_' + T.SKILLS[k]), 'check', { ability: T.SKILLS[k], skill: k, proficient: !!c.skills[k] });
    if (o.dis) { R.cond.dis.push(o.dis); R.adv = R.why.length || R.cond.adv.length ? 'normal' : 'dis'; }
    R.dc = String(dc); if (o.fail) R.then = t => { if (t < dc) log(o.fail); };   // o.fail: what a failed check means (html)
    renderRoll();
  }
  function trapSpring(tr) {
    const c = C(), p = P(c), x = T.trapAt(tr, T.level(c)), sv = tr.save;
    if (!sv) return trapLand(tr, null);
    if (auto()) return trapLand(tr, autoSave(c, sv.abil, x.dc, tr.cond && tr.cond[0]));
    // I roll: the save in the roll dialog (the same path as any save), then the trap lands on its result
    d20Test(`${tr.name}: ${ABN[sv.abil]} save`, saveOf(c, p, sv.abil), adv(p, 'save_' + sv.abil, ...(tr.cond ? ['save_vs_' + tr.cond[0]] : [])), 'save', { ability: sv.abil });
    R.dc = String(x.dc); R.once = true; R.then = tot => trapLand(tr, tot); renderRoll();
    if (R.cond.autoFail) { $('dlg').close(); trapLand(tr, -Infinity); }
  }
  // tot: the save's total (-Infinity: failed outright; null: the trap allows none)
  function trapLand(tr, tot) {
    const c = C(), p = P(c), who = esc(c.name || 'Hero'), x = T.trapAt(tr, T.level(c)), sv = tr.save, ok = sv ? tot >= x.dc : false, out = [];
    if (x.parts.length && (!ok || tr.half)) {
      const n = tr.darts && auto() ? T.roll('1d3').total : 1, parts = [];
      for (const q of x.parts) { let a = 0;
        if (auto()) for (let i = 0; i < n; i++) a += T.roll(q.dice).total;
        else { a = askDice(`${tr.name}: roll ${tr.darts ? '1d3 darts, each ' : ''}${q.dice} ${q.type} damage${ok ? ' (the app halves it)' : ''}.`); if (a == null) return toast(`${esc(tr.name)}: no damage entered. Spring it again to finish.`); }
        parts.push({ amount: ok ? Math.floor(a / 2) : a, type: q.type }); }
      const d = HS.takeDamage(c, p, env(), parts, {}); out.push(`${tr.darts && auto() ? `${n} dart${n > 1 ? 's' : ''}: ` : ''}takes <b>${d.total}</b>${ok ? ' (half)' : ''} → ${c.hp}/${HS.maxHp(c, p)} HP${noteHtml(d.notes)}`); if (d.total) concentrationSave(c, d.total);
    }
    if (tr.cond && !ok) {
      if (heroCondImmune(c).includes(tr.cond[0])) out.push(`immune to ${tr.cond[0]}`);
      else { T.condAdd(c, { k: tr.cond[0], src: `${tr.name}${tr.cond[0] === 'restrained' ? `, Athletics DC ${x.dc} to escape` : ''}` }); out.push(`<b>${tr.cond[0]}</b>${tr.cond[1] ? ': ' + esc(tr.cond[1]) : ''}`); } }
    const m = `<b>${esc(tr.name)}</b> springs on ${who}${sv ? `: ${ABN[sv.abil]} save ${tot === -Infinity ? 'fails' : tot} vs DC ${x.dc}, ${ok ? 'saved' : 'failed'}` : ''}${out.length ? '. ' + out.join('; ') : ok ? ': no effect' : ''}. <span class="muted">${esc(tr.after || '')}</span>`;
    log(m); toast(m); render();
  }
  // A creature's turn starts: its turn resources back, the start-of-turn effects (the engine's, a pack's on.turnStart, a monster's recharge).
  function beginTurn(f) {
    S.combat.cur = f.k; const x = f.o; x.econ = T.freshTurn();
    S.roster.forEach(h => { T.resetRiders(h.riders, 'turn'); if (h.char.hook) h.char.hook.turn = {}; });   // "once a turn" counts every creature's turn
    if (f.hero) {
      S.active = parseInt(f.k.slice(1), 10); fxEndBy(x); const p = P(x);
      x.fxOn = (x.fxOn || []).filter(n => endsOnOf(p, n) !== 'nextTurn');
      const notes = HS.onTurnStart(x, P(x), env()).concat(heroTemp(x), ...S.enemies.map(e => turnTraits(e, true))), ds = x.deathSaves || {};
      if (+x.hp === 0 && !(ds.failures >= 3) && !ds.stable && !(ds.successes >= 3)) notes.push('At 0 HP: roll a death save on the Hit points card');
      const msg = `<b>${esc(f.name)}'s turn</b> (round ${combatRound()}).${noteHtml(notes)}`; log(msg); toast(msg);
    } else if (monOf(x)) foeTurn(x);
    else { const msg = `<b>${esc(f.name)}'s turn</b> (round ${combatRound()}).`; log(msg); toast(msg); }
  }
  // Next in the order: the end-of-turn effects of whoever is done, a new round when the order wraps (effects that run out).
  function passTurn() {
    const order = fighters(), cur = order.find(f => f.k === S.combat.cur), notes = [];
    if (cur && cur.hero) notes.push(...HS.onTurnEnd(cur.o, P(cur.o), env()), ...condEndOfTurn(cur.o)); else if (cur) notes.push(...holdSaves(cur.o));
    const { next, wrapped } = T.nextTurn(order, S.combat.cur, f => f.init == null || (!f.hero && (+f.o.hp <= 0 || f.o.out)));
    if (!next) return toast('No one is in the turn order yet: type each initiative in the list.');
    if (wrapped) { S.round++; notes.push(...fxExpire()); if (mindsOn()) MI().round(); }
    if (cur && notes.length) log(`End of ${esc(cur.name)}'s turn.${noteHtml(notes)}`);
    S.combat.fresh = false; beginTurn(next);
  }
  function endCombat() {
    const n = combatRound();
    S.roster.forEach(({ char: x }) => { const p = P(x), off = (x.fxOn || []).filter(nm => endsOnOf(p, nm) === 'combat'); x.fxOn = (x.fxOn || []).filter(nm => !off.includes(nm)); delete x.econ; delete x.init;
      if (off.length) log(`<b>${esc(off.join(', '))}</b> ends (${esc(x.name || 'Hero')}).`); });
    S.enemies.forEach(e => { delete e.econ; });
    // Ammunition: a minute's search after the fight finds half of what was shot (rounded down)
    S.roster.forEach(({ char: x }) => { Object.entries(x.ammoUsed || {}).forEach(([id, n]) => { const it = (x.inventory || []).find(i => i.id == id), back = Math.floor(n / 2);
      if (it && back) { it.qty = +it.qty + back; log(`${esc(x.name || 'Hero')} recovers ${back} of ${n} ${esc(it.name)} (1 minute's search).`); } }); delete x.ammoUsed; });
    if (mindsOn()) MI().end();
    S.combat = null; log(`<b>Combat ends</b> after ${n} round${n === 1 ? '' : 's'}.`); toast(`Combat over after ${n} round${n === 1 ? '' : 's'}.`);
  }
  // Mounted combat (SRD 5.2.1): a willing creature in the party at least one size larger, which is yours to say. Mounting or dismounting
  // costs half your Speed, once a move. A controlled mount takes your Initiative and can only Dash, Disengage or Dodge. c.mount: its name.
  const mountOf = c => c.mount && (S.roster.find(h => h.char !== c && h.char.name === c.mount && +h.char.hp > 0) || {}).char;
  function mountBar(x, k) {
    if (!S.roster.some(h => h.char === x) || x.sidekick) return '';
    const m = mountOf(x), half = Math.floor(speedOf(x) / 2); if (x.mount && !m) delete x.mount;
    if (m) return `<span class="pill" title="Your mount moves on your turn and can only Dash, Disengage or Dodge">🐎 Riding ${esc(m.name)}</span><button class="small ghost" data-act="ride" data-k="${k}" data-v="">Dismount (${half} ft)</button><button class="small ghost" data-act="rideFall" data-k="${k}" data-v="save" title="You are knocked Prone, or your mount is moved against its will: DEX save DC 10 or fall off, Prone">Knocked: DEX save</button><button class="small ghost" data-act="rideFall" data-k="${k}" data-v="mount" title="Your mount is knocked Prone: your Reaction to land on your feet, or you fall Prone">Mount falls</button>`;
    return S.roster.filter(h => h.char !== x && window.Build.kindOf(h.char) !== 'hero' && +h.char.hp > 0).map(h => `<button class="small ghost" data-act="ride" data-k="${k}" data-v="${esc(h.char.name)}" title="Costs half your Speed. It must be willing and at least one size larger than you">Mount ${esc(h.char.name)} (${half} ft)</button>`).join('');
  }
  // The turn bar: action, Bonus Action, Reaction (tap to mark used or free one), movement and Dash.
  function turnBar(x) {
    if (!S.combat) return ''; const t = turnOf(x), k = keyOf(x), sp = T.NO_MOVE.some(c => (x.conditions || {})[c]) ? 0 : speedOf(x) * (1 + (+t.dash || 0));
    const chip = (kind, label, used, max) => `<button class="chip ${used < max ? 'on' : ''}" data-act="econ" data-k="${k}" data-t="${kind}" aria-pressed="${used < max}" title="Tap to mark it used or free it">${label}${max > 1 ? ` ${max - used}/${max}` : ''}</button>`;
    return `<div class="turnbar"><div class="chips">${chip('action', 'Action', +t.action || 0, 1 + (+t.extra || 0))}${chip('bonus', 'Bonus', +t.bonus || 0, 1)}${chip('reaction', 'Reaction', +t.reaction || 0, 1)}</div>
      <div class="row gap small" style="margin:4px 0 0">${myTurn(x) ? `${S.showMove ? `<label>Moved <input type="number" inputmode="numeric" step="5" min="0" class="narrow" value="${+t.moved || 0}" data-act="moveIn" data-k="${k}" aria-label="${esc(x.name || 'Hero')} feet moved"> of ${sp} ft</label><button class="small ghost" data-act="step" data-k="${k}" data-n="5">+5 ft</button><button class="small ghost" data-act="step" data-k="${k}" data-n="10" title="Difficult terrain, climbing, swimming or crawling: each foot costs 1 extra foot (not with a Climb or Swim Speed)">+5 ft at double cost</button>` : `<span class="muted">Speed ${sp} ft</span>`}${mountBar(x, k)}${(x.conditions || {}).prone ? `<button class="small" data-act="standUp" data-k="${k}" title="Standing up costs half your Speed">Stand up (${Math.floor(speedOf(x) / 2)} ft)</button>` : ''}<button class="small ghost" data-act="dash" data-k="${k}">Dash</button><button class="small ghost" data-act="showMove" aria-pressed="${!!S.showMove}" title="Count the feet moved each turn on the phone, or leave movement to the paper map">${S.showMove ? 'Hide movement' : 'Track movement'}</button>` : S.roster.some(h => h.char === x) ? '<span class="muted">Not your turn: an attack or spell now uses your Reaction (an Opportunity Attack or a readied action).</span>' : ''}
      ${+t.attacks > 0 ? `<span class="pill">${t.attacks} more attack${t.attacks > 1 ? 's' : ''} in this Attack action</span>` : ''}</div></div>`;
  }
  // Advice on the enemies in front of the party (the 2024 XP budget and what a lone hero should worry about). S.noBalance hides it.
  // Who the XP budget is for: the heroes. A familiar, a summon, a steed, a sidekick or a Wild Shape form (its druid is already
  // counted) adds no budget of its own; a party of only such creatures counts them all, so there is always a budget.
  const budgetParty = () => { const hs = S.roster.filter(h => h.formOf == null && window.Build.kindOf(h.char) === 'hero'); return (hs.length ? hs : S.roster).map(h => ({ name: h.char.name || 'Hero', level: T.level(h.char) })); };
  function balanceCard() {
    const foes = S.enemies.filter(e => e.hp > 0 && !e.out).map(e => monOf(e)).filter(Boolean); if (!foes.length) return '';
    const party = S.roster.map(h => ({ name: h.char.name || 'Hero', level: T.level(h.char), hp: +h.char.hp || 0, maxHp: HS.maxHp(h.char, P(h.char)) }));
    const bp = budgetParty(), diff = E.rules.encounterDifficulty(bp.map(h => h.level), foes.map(m => m.cr)), warn = S.noBalance ? [] : T.balanceWarnings(party, foes, diff);
    return `<p class="small" style="margin:8px 0 0"><b>${diff.rating}</b> <span class="muted">${diff.xp} XP · budget ${diff.budget.low} / ${diff.budget.moderate} / ${diff.budget.high}${bp.length < S.roster.length ? `, for ${bp.length} hero${bp.length > 1 ? 'es' : ''} (companions add none)` : ''}</span>
      <button class="ghost small" data-act="balance" aria-pressed="${!S.noBalance}">${S.noBalance ? 'Show warnings' : 'Hide warnings'}</button></p>${warn.length ? `<ul class="small instr" style="margin:4px 0 0;padding-left:18px">${warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}`;
  }
  function combatCard() {
    if (!S.combat) return `<section class="card"><p class="small muted" style="margin:0 0 8px">Start combat to roll initiative and count each creature's action, Bonus Action and Reaction.</p>
      <div class="row gap"><div class="seg surprise" role="group" aria-label="Who is surprised">${[['', 'No surprise'], ['party', 'We\'re surprised'], ['enemies', 'They\'re surprised']].map(([v, l]) => `<button data-act="surprise" data-v="${v}" aria-pressed="${surprise === v}">${l}</button>`).join('')}</div><button data-act="combatStart">Start combat</button><button class="small ghost" data-act="water" aria-pressed="${!!S.water}" title="Underwater combat: Disadvantage on melee weapon attacks without a Swim Speed (unless Piercing) and on ranged weapon attacks, which miss beyond normal range; Resistance to Fire damage for everything">${S.water ? '🌊 Underwater: on' : 'Underwater'}</button></div>
      ${balanceCard()}
      <label class="small">Enemy minds <select id="mindsSel"><option value="suggest"${(S.minds || 'suggest') === 'suggest' ? ' selected' : ''}>Suggested: an intention at the start, a nudge when you ask</option><option value="auto"${S.minds === 'auto' ? ' selected' : ''}>Auto: a nudge on each enemy turn</option><option value="off"${S.minds === 'off' ? ' selected' : ''}>Manual: you decide everything</option></select></label></section>`;
    const order = fighters(), sur = combatRound() === 1 && S.combat.surprise;
    return `<section class="card combat"><div class="row"><h2>Combat · Round ${combatRound()}</h2><span class="row gap" style="margin:0"><button class="primary" data-act="turnNext">Next turn</button><button class="ghost small" data-act="combatEnd">End combat</button><button class="small ghost" data-act="water" aria-pressed="${!!S.water}" title="Underwater combat: Disadvantage on melee weapon attacks without a Swim Speed (unless Piercing) and on ranged weapon attacks, which miss beyond normal range; Resistance to Fire damage for everything">${S.water ? '🌊 Underwater: on' : 'Underwater'}</button></span></div>
      <ol class="order">${order.map(f => { const x = f.o, conds = Object.keys(x.conditions || {}).filter(k => x.conditions[k]), cur = f.k === S.combat.cur;
        return `<li class="${cur ? 'on' : ''} ${!f.hero && (+x.hp <= 0 || x.out) ? 'down' : ''}"${cur ? ' aria-current="step"' : ''}><input type="number" inputmode="numeric" class="narrow" value="${f.init != null ? esc(f.init) : ''}" placeholder="?" data-act="initIn" data-k="${f.k}" aria-label="${esc(f.name)} initiative">
          <button class="who ghost" data-act="goto" data-k="${f.k}" aria-label="Show ${esc(f.name)}${cur ? ', its turn' : ''}">${esc(f.name)}${cur ? ' <span class="pill">its turn</span>' : ''}${sur && (sur === 'party') === !!f.hero ? ' <span class="pill" title="Surprised: Disadvantage on its Initiative roll">Surprised</span>' : ''}</button>
          ${hpMini(+x.hp || 0, f.hero ? HS.maxHp(x, P(x)) : x.maxHp, !f.hero)}<span class="pill">AC ${esc(f.hero ? P(x).ac : x.ac)}</span>
          ${conds.length ? `<span class="conds">${conds.map(k => `<span class="pill">${esc(k)}</span>`).join('')}</span>` : ''}</li>`; }).join('')}</ol></section>`;
  }

  // ---------- an enemy's action against the party: target, hit or saves, damage after their defenses, conditions ----------
  let FA = null;
  const OPEN = new Set();   // enemy sections left open stay open when the page redraws
  document.addEventListener('toggle', ev => { const k = ev.target.dataset && ev.target.dataset.keep; if (k) { if (ev.target.open) OPEN.add(k); else OPEN.delete(k); } }, true);
  const foeNow = () => S.enemies.find(x => x.id == FA.e);
  const party = () => S.roster.map((x, i) => [x.char, i]).filter(([ch]) => !((ch.deathSaves || {}).failures >= 3) || S.roster.length === 1);   // a hero at 0 HP can still be hit (a failed death save); a dead one is left alone
  const chOf = i => S.roster[i].char;
  function openFoe(e, a, o = {}) {
    FA = Object.assign({ e: e.id, a, to: [S.active], adv: 'normal', extra: [], trx: [], alt: false, outcome: null, saves: {}, ohs: {}, dmg: false, text: '' }, o);
    if (!o.adv) foeMode();
    A = null; renderFoe(); if (!$('dlg').open) $('dlg').showModal();
  }
  // Advantage on its attack: the target's effects (Blur), features (Reckless Attack, Multiattack Defense) and conditions on both sides.
  function foeMode() {
    const e = foeNow(), c = chOf(FA.to[0]), p = P(c), m = condMods(looks(e, (monOf(e) || {}).senses), looks(c, p.senses), FA.a.kind === 'ranged', Object.assign({ within5: FA.w5, cover: FA.cover, dis: (FA.a.kind === 'ranged' || FA.a.kind === 'melee') && wetWeapon(FA.a.kind === 'ranged', swims((monOf(e) || {}).speed), ((FA.a.damage || [])[0] || {}).type) || undefined }, SIGHT[FA.sight]));
    const d = F.rules.defenseMods(HS.host(c, p, env()), { attackerId: e.id, incapacitated: !!(c.conditions || {}).incapacitated });
    const adv = m.adv.concat(d.adv, p.attackers.filter(x => x.mode !== 'dis').map(x => x.src)), dis = m.dis.concat(d.dis, p.attackers.filter(x => x.mode === 'dis').map(x => x.src));
    const bf = FA.a.kind === 'melee' && +c.hp < +c.maxHp && ((monOf(e) || {}).traits || []).find(t => /Advantage on melee attack rolls against any creature that doesn't have all its (?:HP|Hit Points)/i.test(t.text || ''));
    if (bf) adv.push(bf.name);   // Blood Frenzy
    if (d.noAdv && adv.length) { adv.length = 0; dis.push(`${d.noAdv} (no Advantage against it)`); }
    FA.adv = adv.length && !dis.length ? 'adv' : dis.length && !adv.length ? 'dis' : 'normal'; FA.autoCrit = m.autoCrit; FA.autoFail = m.autoFail;
    FA.advWhy = [adv.length && `Advantage: ${adv.join(', ')}`, dis.length && `Disadvantage: ${dis.join(', ')}`, m.autoCrit && 'a hit is a Critical Hit (within 5 ft)', m.autoFail].filter(Boolean);
  }
  function foeCommit() {
    if (FA.paid) return; FA.paid = true; const e = foeNow();
    if (FA.key && T.foeLimit(FA.a)) foeSpend(e, FA.key);
    if (FA.legend) e.legendUsed = (+e.legendUsed || 0) + FA.legend;
    if (FA.cast) foeSpend(e, FA.cast);
  }
  // who the damage reaches, and how much of it: a hit; a failed save; a made save with half (Evasion: half or none on DEX)
  function foeShare(i) {
    const a = FA.a, ev = a.save && a.save.abil === 'dex' && P(chOf(i)).evasion;   // fx evasion: Evasion, Leading Evasion
    if (FA.outcome === 'hit' || FA.outcome === 'crit') return 1;
    if (FA.outcome !== 'saves') return 0;
    if (FA.saves[i] === 'fail') return ev && a.save.half ? 0.5 : 1;
    return FA.saves[i] === 'saved' && a.save.half && !ev ? 0.5 : 0;
  }
  function renderFoe() {
    const e = foeNow(), m = monOf(e), a = FA.a, atk = a.toHit != null, sv = !!a.save, crit = FA.outcome === 'crit';
    const dm = foeParts(), ptxt = dm.map(d => `${T.diceLabel(d.dice, crit)} ${d.type}`).join(' + ');
    let h = `<h2>${esc(e.name)}: ${esc(a.name)}</h2>`;
    if (FA.plan) h += `<p class="small">${FA.plan.length > 1 ? `Multiattack: attack ${FA.k + 1} of ${FA.plan.length}` : 'Which attack'}</p>${FA.outcome ? '' : `<div class="chips">${m.actions.map((x, i) => x.name !== 'Multiattack' && attackish(x) && (x === a || !foeSpent(e, x, 'actions' + i)) ? `<button class="chip ${x === a ? 'on' : ''}" data-act="foeSwap" data-i="${i}">${esc(x.name)}</button>` : '').join('')}</div>${swapCasts(e, m)}`}`;
    h += `<details><summary class="small muted">Stat block text</summary><p class="small">${esc(a.text || '')}</p></details>`;
    if (!FA.outcome) {
      const live = party();
      if (sv) h += `<fieldset><legend>Who makes the save</legend>${live.map(([c, i]) => `<label class="small"><input type="checkbox" data-act="foeTo" data-t="${i}" ${FA.to.includes(i) ? 'checked' : ''}> ${esc(c.name || 'Hero')}</label>`).join(' ')}</fieldset>`;
      else if (dm.length || atk) h += `<label>Target <select id="foeTo">${live.map(([c, i]) => `<option value="${i}" ${FA.to[0] === i ? 'selected' : ''}>${esc(c.name || 'Hero')} (AC ${P(c).ac}, ${+c.hp > 0 ? `${c.hp} HP` : 'down'})</option>`).join('')}</select></label>`;
      (a.damage || []).forEach((d, i) => { if (d.if) h += `<label class="small"><input type="checkbox" data-act="${d.alt ? 'foeAlt' : 'foeExtra'}" data-i="${i}" ${(d.alt ? FA.alt : FA.extra.includes(i)) ? 'checked' : ''}> ${d.alt ? 'Instead' : 'Plus'} ${esc(d.dice)} ${esc(d.type)} if ${esc(d.if)}</label>`; });
      T.foeExtras(m, a).forEach(x => { h += `<label class="small"><input type="checkbox" data-act="foeTrx" data-i="${x.i}" ${FA.trx.includes(x.i) ? 'checked' : ''}> Plus ${esc(x.dice)} ${esc(x.type)} (${esc(x.name)}${x.once ? ', once a turn' : ''})</label>`; });
      if (atk) {
        const t = chOf(FA.to[0]), ac = P(t).ac + (COVER[FA.cover] || 0), hint = [hasTrait(m, 'Pack Tactics') && 'Pack Tactics: Advantage if an ally of it is within 5 ft of the target', hasTrait(m, 'Sunlight Sensitivity') && 'Sunlight Sensitivity: Disadvantage in sunlight'].filter(Boolean);
        h += `<div class="seg" role="group" aria-label="Advantage">${['dis', 'normal', 'adv'].map(v => `<button data-act="foeAdv" data-v="${v}" aria-pressed="${FA.adv === v}">${{ dis: 'Disadvantage', normal: 'Normal', adv: 'Advantage' }[v]}</button>`).join('')}</div><div class="row gap">${coverSel('foeCover', FA.cover, 'Target\'s cover')}${sightSel('foeSight', FA.sight)}</div>${near5Matters(t) ? near5Box('foeW5', FA.w5, a.kind === 'ranged') : ''}${hint.length || (FA.advWhy || []).length ? `<p class="small muted">${esc(hint.concat(FA.advWhy || []).join('. '))}</p>` : ''}`;
        h += auto() ? `<button class="primary wide" data-act="foeAtk" ${FA.autoFail ? 'disabled' : ''}>Roll attack (d20 ${T.sign(a.toHit)}) vs AC ${ac}</button>`
          : `<p class="instr">Roll <b>${FA.adv === 'normal' ? 'd20' : '2d20, keep ' + (FA.adv === 'adv' ? 'higher' : 'lower')} ${T.sign(a.toHit)}</b> vs AC ${ac}</p><div class="row gap"><button class="danger" data-act="foeSet" data-v="miss">Miss</button><button class="primary" data-act="foeSet" data-v="hit">Hit</button><button data-act="foeSet" data-v="crit">Crit (nat 20)</button></div>`;
      } else if (sv) {
        h += `<p class="instr">Each target makes a <b>${ABN[a.save.abil]} save against DC ${a.save.dc}</b>${a.save.half ? ' (half damage on a success)' : ''}.</p>${a.save.abil === 'dex' ? coverSel('foeCover', FA.cover, 'Their cover (adds to DEX saves)') : ''}`;
        h += auto() ? '<button class="primary wide" data-act="foeSaves">Roll their saves</button>'
          : FA.to.map(i => `<div class="row gap"><span>${esc(chOf(i).name || 'Hero')} (${T.sign(saveOf(chOf(i), P(chOf(i)), a.save.abil))})</span><button class="small ${FA.saves[i] === 'fail' ? 'primary' : 'ghost'}" data-act="foeSv" data-t="${i}" data-v="fail">Failed</button><button class="small ${FA.saves[i] === 'saved' ? 'primary' : 'ghost'}" data-act="foeSv" data-t="${i}" data-v="saved">Saved</button></div>`).join('')
            + `<button class="primary wide" data-act="foeSet" data-v="saves" ${FA.to.every(i => FA.saves[i]) ? '' : 'disabled'}>Done</button>`;
      } else h += `<button class="primary wide" data-act="foeSet" data-v="hit">${dm.length ? 'It hits' : 'Use it'}</button>`;
    } else {
      h += `<p class="result">${FA.text}</p>`;
      const hitT = FA.to.filter(i => foeShare(i) > 0);
      if (dm.length && hitT.length && !FA.dmg) {
        const types = [...new Set(dm.map(d => d.type))], multi = types.length > 1 && hitT.some(i => T.caresAbout(heroDef(chOf(i)), types));
        if (auto()) h += `<button class="primary wide" data-act="foeDmg">Roll damage (${esc(ptxt)})</button>`;
        else h += `<p class="instr">Roll <b>${esc(ptxt)}</b>${crit ? ' <span class="small">(dice doubled for the crit)</span>' : ''}${FA.outcome === 'saves' ? ' <span class="small">(type the full roll: halves are worked out)</span>' : ''}</p>`
          + (multi ? types.map(t => `<label class="small">${esc(t)} <input type="number" inputmode="numeric" min="0" data-dtype="${esc(t)}" class="narrow"></label>`).join(' ') : `<input type="number" id="foeDmgIn" inputmode="numeric" min="0" placeholder="Total damage" aria-label="Damage rolled">`)
          + ` <button class="primary" data-act="foeDmgIn">Apply</button>`;
      }
      const landed = FA.outcome === 'saves' ? FA.to.filter(i => FA.saves[i] === 'fail') : FA.outcome === 'miss' ? [] : FA.to;
      if (landed.length && (FA.dmg || !dm.length)) landed.forEach(i => {
        const c = chOf(i), imm = heroCondImmune(c), oh = a.onHitSave;
        if (oh && !FA.ohs[i]) h += auto() ? `<button class="small" data-act="foeOhs" data-t="${i}">${esc(c.name || 'Hero')}: roll the ${ABN[oh.abil]} save (DC ${oh.dc})</button>`
          : `<p class="small">${esc(c.name || 'Hero')}: ${ABN[oh.abil]} save DC ${oh.dc}${(od => od ? `; on a failure ${esc(od.dice)} ${esc(od.type)}${od.half ? ' (half on a success)' : ''}, take it as Damage` : '')(T.ohsDamage(a))}. <button class="small ghost" data-act="foeOhSet" data-t="${i}" data-v="fail">Failed</button> <button class="small ghost" data-act="foeOhSet" data-t="${i}" data-v="saved">Saved</button></p>`;
        if (oh && FA.ohs[i] === 'saved') return;
        (a.conditions || []).forEach(k => { h += imm.includes(k) ? `<p class="small">${esc(c.name)} is immune to ${esc(k)}.</p>` : (c.conditions || {})[k] ? `<p class="small">${esc(c.name)}: ${esc(k)} ✓</p>`
          : `<button class="small" data-act="foeCond" data-t="${i}" data-c="${esc(k)}">${esc(k)} on ${esc(c.name || 'Hero')}${a.escapeDC ? ` (escape DC ${a.escapeDC})` : ''}</button> `; });
      });
      if (FA.plan && FA.k < FA.plan.length - 1 && (FA.dmg || !dm.length || !hitT.length)) h += `<button class="primary wide" data-act="foeNext">Next attack (${FA.k + 2} of ${FA.plan.length})</button>`;
    }
    h += `<div class="row end gap"><button class="ghost" data-act="close">Done</button></div>`;
    $('dlgBody').innerHTML = h;
  }
  // Its damage: the stat block's parts you ticked, plus a trait's extra damage you ticked (Sneak Attack, Martial Advantage).
  const foeParts = () => T.foeDamage(FA.a, FA).concat(T.foeExtras(monOf(foeNow()), FA.a).filter(x => FA.trx.includes(x.i)));
  const spellcastingOf = m => [].concat(m.actions || [], m.bonusActions || []).find(x => /^Spellcasting/.test(x.name));
  // "It can replace one attack with a use of Spellcasting (to cast X)": its spells as chips (only X when the text names it).
  function swapCasts(e, m) {
    const ma = (m.actions || []).find(x => x.name === 'Multiattack'), sc = spellcastingOf(m); if (!sc || !ma || !/Spellcasting/.test(ma.text)) return '';
    const only = (T.foeRef(m, ma) || {}).spell, xs = [].concat(...T.castGroups(sc.text).map(g => g.spells)).filter(x => !only || x.toLowerCase().startsWith(only.replace(/\s*\(.*$/, '').toLowerCase()));
    return xs.length ? `<div class="chips small"><span>Spellcasting:</span>${xs.map(x => `<button class="chip" data-act="foeSwapCast" data-s="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '';
  }
  // The damage reaches each target after its share (half on a save), its resistances and its reactions; Concentration and death saves follow.
  function foeDamage(parts, text) {
    const e = foeNow(), a = FA.a, out = [];
    FA.to.forEach(i => {
      const f = foeShare(i); if (!f) return;
      const c = chOf(i), was = +c.hp, mine = parts.map(x => Object.assign({}, x, { amount: Math.floor(x.amount * f) }));
      const d = HS.takeDamage(c, P(c), env(), mine, { attack: a.toHit != null, melee: a.kind === 'melee', spell: !!a.spell, source: HS.targetOf(e, MONSTERS), crit: FA.outcome === 'crit' });
      out.push(`${esc(c.name || 'Hero')} takes <b>${d.total}</b>${f < 1 ? ' (half)' : ''} → ${c.hp}/${c.maxHp}${+c.hp === 0 ? ' <b>Down!</b>' : ''}${noteHtml(d.notes)}`);
      if (d.total) concentrationSave(c, d.total);
    });
    FA.dmg = true;
    const msg = `<b>${esc(e.name)}</b> ${esc(a.name)}: ${esc(text)}<br>${out.join('<br>')}`;
    FA.text += `<br>${msg}`; log(msg); toast(msg); renderFoe(); render();
  }
  // A monster's Spellcasting: a spell the engine knows becomes an action with the stat block's DC and to-hit.
  function foeSpell(e, a, name) {
    const d = E.findSpell && E.findSpell(name.replace(/\s*\(.*\)$/, '')), { dc, hit } = T.foeCasting(monOf(e) || {}, a);
    if (!d || !(d.attack || d.save || (d.damage || []).length)) return null;
    const sd = T.spellDice(d, 1, Math.max(d.level || 0, T.castLevel(name)));   // "(level 3 version)"; shortcut: cantrips stay at their base dice until the books say how they scale
    return { name, spell: true, text: d.text, toHit: d.attack ? hit : undefined, save: d.save ? { abil: d.save, dc, half: !!d.saveHalf } : undefined, kind: d.attack === 'melee' ? 'melee' : 'ranged',
      damage: sd.dice && !d.heal ? [{ dice: sd.dice, type: sd.type || '' }] : [], conditions: T.CONDITIONS.filter(k => new RegExp(`\\b${k}\\b`, 'i').test(d.condition || '')) };
  }

  // ---------- events ----------
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-act],[data-mode],[data-tab]'); if (!b) return; const act0 = b.dataset.act;
    if (b.dataset.mode) { S.mode = b.dataset.mode; toast(auto() ? 'Auto roll: the app rolls the dice.' : 'Tell me what to roll: you roll real dice and type in the result.'); return render(); }
    if (act0 === 'undo') return undo();
    if (act0 === 'actions') { renderActions(); return $('dlg').showModal(); }
    if (/^act(Do|Help|Hide|Skill|Grab|Dash)$/.test(act0 || '')) return actDo(act0, b);
    if (act0 === 'fxUse') { const c = C(), e = (c.effects || []).find(x => x.id == b.dataset.id); if (!e || (S.combat && !T.spendTurn(turnOf(c), 'reaction', { conds: c.conditions }).ok && !toast(`${esc(c.name || 'Hero')} has no Reaction left.`))) return; c.effects = c.effects.filter(x => x !== e); log(`<b>${esc(c.name || 'Hero')}</b> uses their Reaction: ${esc(e.name.replace(/^Readied: /, ''))}.`); return render(); }
    if (act0 === 'fxEnd') { const c = C(); c.effects = (c.effects || []).filter(e => e.id != b.dataset.id); return render(); }
    if (act0 === 'quick') return openQuick(b.dataset.v);
    if (act0 === 'reset') return openReset();
    if (act0 === 'resetAll') return resetAll();   // before anything below can save the old state again
    if (/^q(Die|Roll|Re|Ask)$/.test(act0 || '')) return quickAct(act0, b);
    if (b.dataset.tab) { S.tab = b.dataset.tab; window.scrollTo(0, 0); return render(); }
    const c = C(), act = b.dataset.act, id = b.dataset.id;
    const amt = () => Math.max(0, parseInt(($('hpAmt') || {}).value, 10) || 0);
    switch (act) {
      case 'edit': return openEdit();
      case 'close': $('dlg').close(); return;
      case 'saveEdit': return saveEdit();
      case 'addWeapon': return $('ed-weapons').insertAdjacentHTML('beforeend', weaponRow());
      case 'addRes': return $('ed-res').insertAdjacentHTML('beforeend', resRow());
      case 'rowDel': return b.closest('.wrow').remove();
      case 'hp': {
        const n = amt(); if (!n) return;
        if (b.dataset.dir === 'dmg') {   // reactions (Uncanny Dodge, Deflect Attacks) only for an attack; Relentless Rage and the like at 0 HP
          const d = HS.takeDamage(c, P(c), env(), [{ amount: n, type: ($('hpType') || {}).value || '' }], { attack: !!($('hpAtk') || {}).checked });
          const msg = `You take <b>${d.total}</b>${d.total !== n ? ` (of ${n})` : ''} damage → ${c.hp}/${c.maxHp}${noteHtml(d.notes)}`; log(msg); if (d.notes.length) toast(msg); if (d.total) concentrationSave(c, d.total);
        }
        else if (b.dataset.dir === 'heal') { if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; HS.heal(c, P(c), n); log(`You heal <b>${n}</b> → ${c.hp}/${HS.maxHp(c, P(c))}`); }
        else c.tempHp = Math.max(+c.tempHp || 0, n);
        break;
      }
      case 'stabilize': {   // another hero's action: a DC 10 Wisdom (Medicine) check, or a Healer's Kit with no check
        const down = c, i = +b.dataset.i, x = S.roster[i].char, done = how => { down.deathSaves = { successes: 0, failures: 0, stable: true }; log(`${esc(x.name || 'Hero')} stabilizes ${esc(down.name || 'Hero')} (${how}): Stable at 0 HP, and back at 1 HP after 1d4 hours.`); };
        if (!payTurn(x, 'action', 'stabilize')) return;
        if (b.dataset.kit) { done('Healer\'s Kit, one use'); break; }
        S.active = i; const p = P(x); d20Test(`Medicine: stabilize ${down.name || 'Hero'}`, skillBonus(x, p, 'medicine'), adv(p, 'skill_medicine', 'check_wis'), 'check', { ability: 'wis', skill: 'medicine', proficient: !!x.skills.medicine });
        R.dc = '10'; R.then = total => { if (total >= 10) done(`Medicine ${total}`); }; renderRoll(); return render();
      }
      case 'defeat': { const out = T.DEFEAT[Math.floor(Math.random() * T.DEFEAT.length)]; c.deathSaves = { successes: 0, failures: 0, stable: true };
        const m = `<b>Defeat (house rule)</b>: ${esc(c.name || 'Hero')} does not die. ${esc(out)}`; log(m); toast(m); break; }
      case 'foeKO': { const e = S.enemies.find(x => x.id == id); e.hp = 1; (e.conditions = e.conditions || {}).unconscious = true;
        log(`<b>${esc(e.name)}</b> is knocked out instead of killed (a melee attack only): 1 HP and Unconscious until it regains HP or someone wakes it; it starts a Short Rest.`); break; }
      case 'ds': { const k = b.dataset.kind, i = +b.dataset.i; c.deathSaves[k] = c.deathSaves[k] > i ? i : i + 1; break; }
      case 'deathRoll': {
        const p = P(c), why = adv(p, 'death'), ds = c.deathSaves; if (ds.stable || ds.failures >= 3) return; let r0, mine = '';
        if (auto()) { r0 = T.rollD20(-exh(c), why.length ? 'adv' : 'normal'); r0.total += fxDice(p.d20Dice('save')).total; }   // a death save is a saving throw: Bless counts
        else { const v = prompt(`Death save: roll ${why.length ? '2d20 and keep the higher' : 'a d20'}.\n\nType the d20 you keep.`), nat = parseInt(v, 10); if (!(nat >= 1 && nat <= 20)) return; r0 = { nat, total: nat - exh(c), rolls: [nat] }; mine = ', your dice'; }
        const r = HS.onD20(c, p, env(), 'death', r0, { dc: 10 }), n = r.nat;
        if (n === 20) { c.hp = 1; c.deathSaves = { successes: 0, failures: 0 }; } else if (n === 1) ds.failures = Math.min(3, ds.failures + 2); else if (r.total >= 10) ds.successes = Math.min(3, ds.successes + 1); else ds.failures = Math.min(3, ds.failures + 1);
        const m = `Death save: <b>${n}</b>${r.total !== n ? ` (total ${r.total})` : ''}${why.length || mine ? ` <span class="muted">(${esc([why.length && `Advantage: ${why.join(', ')}`].filter(Boolean).join('') + mine).replace(/^, /, '')})</span>` : ''}${n === 20 ? ' — back up with 1 HP!' : n === 1 ? ' — two failures' : r.total >= 10 ? ' — success' : ' — failure'}${noteHtml([r.note])}`; log(m); toast(m);
        break; }
      case 'init': { const p = P(c), notes = HS.onInitiative(c, p, env()); if (notes.length) log(`<b>Initiative</b>${noteHtml(notes)}`); return d20Test('Initiative', p.initBonus, adv(p, 'initiative'), 'initiative'); }
      case 'check': { const p = P(c); return d20Test(`${ABN[b.dataset.a]} check`, p.mods[b.dataset.a], adv(p, 'check_' + b.dataset.a), 'check', { ability: b.dataset.a }); }
      case 'save': { const p = P(c), a = b.dataset.a, vs = ($('saveVs') || {}).value || ''; return d20Test(`${ABN[a]} save${vs ? ` vs ${vs}` : ''}`, saveOf(c, p, a), adv(p, 'save_' + a, ...(vs ? ['save_vs_' + vs] : [])), 'save', { ability: a, against: vs }); }
      case 'toolCheck': { const p = P(c); return d20Test('Tool check', p.mods.dex + p.pb, adv(p, 'check_dex'), 'check', { ability: 'dex', tool: { prof: true, skill: false } }); }
      case 'skill': { const p = P(c), k = b.dataset.s; return d20Test(T.SKILL_NAMES[k], skillBonus(c, p, k), adv(p, 'skill_' + k, 'check_' + T.SKILLS[k]), 'check', { ability: T.SKILLS[k], skill: k, proficient: !!c.skills[k] }); }
      case 'toggle': return toggleFeature(b.dataset.n);
      case 'feat': return useFeature(b.dataset.n, id, b.dataset.o, +b.dataset.up || 0);
      case 'runGo': { const r = RUN, ask = { target: S.enemies.find(x => x.id == $('runTo').value), d20s: ($('runD20') || {}).value, dmgs: ($('runDmg') || {}).value }; return afterClose(() => useFeature(r.name, r.itemId, r.oi, 0, ask)); }
      case 'charge': { const it = c.inventory.find(x => x.id == id), max = itemDef(it).charges, left = max - (+it.used || 0); it.used = +b.dataset.i < left ? max - +b.dataset.i : max - +b.dataset.i - 1; break; }
      // A light source burns on the campaign clock: a torch or candle is used up, a lamp or lantern burns a flask of Oil (counted when the inventory has an Oil line).
      case 'light': { const it = c.inventory.find(x => x.id == id), l = T.lightOf(it.name), oil = l.oil && c.inventory.find(x => /^oil\b/i.test(x.name));
        if (oil && !(+oil.qty > 0)) return toast(`No Oil left for the ${esc(it.name)}.`);
        const spent = l.oil ? oil : it; if (spent && !l.keep) { if (+spent.qty > 1) spent.qty = +spent.qty - 1; else if (l.oil) spent.qty = 0; else c.inventory = c.inventory.filter(x => x !== it); }
        const nm = `${it.name} (lit)`; c.spellFx = (c.spellFx || []).filter(f => f.name !== nm).concat({ name: nm, mods: {}, text: l.text, turns: l.hours * 600, until: S.round + l.hours * 600 });
        log(`🔥 <b>${esc(c.name || 'Hero')}</b> lights a ${esc(it.name)}: ${esc(l.text)}, for ${l.hours} hour${l.hours > 1 ? 's' : ''} on the clock.`); break; }
      case 'wear': wear(c, c.inventory.find(x => x.id == id)); break;
      case 'equip': { const it = c.inventory.find(x => x.id == id); it.equipped = it.equipped === false; if (!it.equipped) it.attuned = false; break; }
      case 'attune': {
        const it = c.inventory.find(x => x.id == id), p = P(c);
        if (!it.attuned && p.attuned >= p.attuneMax) return toast(`You can be attuned to ${p.attuneMax} items at once. End one first.`);
        const who = !it.attuned && F.canAttune(c, itemDef(it)); if (who && !confirm(`Only ${who} can attune to ${it.name}. Attune anyway?`)) return;
        it.attuned = !it.attuned; if (it.attuned) it.equipped = true; break;
      }
      case 'itemAttack': {
        const it = c.inventory.find(x => x.id == id), base = $('base-' + id).value.trim();
        if (!F.WEAPONS[base]) { toast('Pick the kind of weapon it is from the list, such as Longsword.'); return $('base-' + id).focus(); }
        toast(`<b>${esc(itemAttack(c, itemDef(it), base))}</b> is now an attack on the Play page.`); break;
      }
      case 'cond': c.conditions = c.conditions || {}; c.conditions[b.dataset.k] = !c.conditions[b.dataset.k]; if (!c.conditions[b.dataset.k]) T.condDrop(c, x => x.k === b.dataset.k); break;
      case 'condAdd': { const x = T.condAdd(c, { k: $('cfK').value, src: $('cfSrc').value.trim(), rounds: $('cfR').value, abil: $('cfA').value, dc: $('cfDc').value });
        if (x.abil && !x.dc) { T.condDrop(c, y => y === x); return $('cfDc').focus(); }
        log(`${esc(c.name || 'Hero')} is <b>${esc(x.k)}</b>${x.src ? ` (${esc(x.src)})` : ''}${x.rounds ? `, ${x.rounds} rounds` : ''}${x.dc ? `, ${ABN[x.abil]} save DC ${x.dc} ends it` : ''}.`); break; }
      case 'condEnd': { const g = T.condDrop(c, x => x.id == id)[0]; if (g) log(`${esc(c.name || 'Hero')}: <b>${esc(g.k)}</b>${g.src ? ` (${esc(g.src)})` : ''} ends.`); break; }
      case 'exh': addExh(c, +b.dataset.d); break;
      case 'exhFree': { const k = b.dataset.k, v = (c.exhFrom || {})[k] || 0; delete c.exhFrom[k]; if (k === 'suffocation') { c.exhaustion = Math.max(0, (+c.exhaustion || 0) - v); log(`${esc(c.name || 'Hero')} breathes again: Exhaustion ${c.exhaustion}.`); } else log(`${esc(c.name || 'Hero')} has ${k === 'dehydration' ? 'drunk' : 'eaten'} their fill: a Long Rest can take that Exhaustion off now.`); break; }
      case 'auraOut': c.auraOut = !c.auraOut; break;
      case 'heroic': c.hook = c.hook || {}; c.hook.heroic = !c.hook.heroic; log(`${esc(c.name || 'Hero')} ${c.hook.heroic ? 'gains' : 'spends'} Heroic Inspiration.`); break;
      case 'poolHeal': {   // spend points (or dice) from a healing pool on yourself; for someone else, lower the number and use their Heal box
        const t = c.trackers.find(x => x.id == id), n = Math.max(0, parseInt($('pool-' + id).value, 10) || 0), d = (P(c).list.find(x => !x.item && x.name === b.dataset.n) || {}).def || {};
        if (!n) return $('pool-' + id).focus(); if (n > left(t)) return toast(`<b>${esc(t.name)}</b>: only ${left(t)} left.`);
        if (d.poolDie && !auto()) { t.used = (+t.used || 0) + n; toast(`<b>${esc(t.name)}</b>: roll <b>${n}${d.poolDie}</b> and add it with the Heal button.`); break; }
        const r = d.poolDie ? T.roll(n + d.poolDie) : { total: n, text: '' }; t.used = (+t.used || 0) + n;
        if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; HS.heal(c, P(c), r.total);
        const msg = `<b>${esc(t.name)}</b> heals ${esc(c.name || 'you')} for <b>${r.total}</b>${r.text ? ` <span class="muted">(${esc(r.text)})</span>` : ''} → ${c.hp}/${c.maxHp} HP`; log(msg); toast(msg); break;
      }
      case 'use': { const t = c.trackers.find(x => x.id == id); const left = +t.max - (+t.used || 0); t.used = +b.dataset.i < left ? +t.max - +b.dataset.i : +t.max - +b.dataset.i - 1; break; }
      case 'slot': { const s = c.spellSlots[b.dataset.lv]; const left = s.max - s.used; s.used = +b.dataset.i < left ? s.max - +b.dataset.i : s.max - +b.dataset.i - 1; break; }
      case 'rest': rest(b.dataset.kind); break;
      // A Long Rest that is stopped: after at least 1 hour it gives a Short Rest's benefits; picking it up again takes the hours left plus 1 for each interruption.
      case 'restCut': { const need = +c.lrHours || 8, v = prompt(`How many hours had ${c.name || 'the hero'} rested before the interruption? (0 to ${need - 1})`); if (v == null) return;
        const h = Math.max(0, Math.min(need - 1, parseInt(v, 10) || 0)); if (h) pass(h);
        if (h >= 1 && +c.hp >= 1) rest('short', true);
        c.lrHours = need - h + 1; log(`<b>Long Rest interrupted</b> after ${h} hour${h === 1 ? '' : 's'}${h >= 1 ? `: ${esc(c.name || 'the hero')} has a Short Rest's benefits` : ': no benefit'}. Resuming it now takes ${c.lrHours} more hours (1 more for the interruption).`); break; }
      case 'dawn': dawn(); break;
      case 'hitDie': spendHitDie(+b.dataset.die); break;
      case 'export': return exportSave();
      case 'backup': return exportCampaign();
      case 'newChar': return window.Creator.open(addHero);
      case 'sidekick': return window.Creator.sidekick(Math.round(S.roster.reduce((n, x) => n + T.level(x.char), 0) / S.roster.length), addHero);   // the party's average level
      case 'levelUp':
        if (c.build) return window.Creator.levelUp(c, (sheet, riders) => { HERO().char = sheet; syncRiders(riders); toast(`<b>${esc(sheet.name)}</b> is now level ${sheet.level}.`); render(); });
        if (window.Build.kindOf(c) === 'companion') return toast('A companion stays at its stat block and does not take levels. Change it under Edit.');
        if (c.sidekick && +c.level < 20) return window.Creator.sidekickLevelUp(c, () => {   // its new choices, ASI and Expertise are asked; new spells open the spell step
          const was = (c.spells || []).length; syncRiders(c.sidekick.riders); toast(`<b>${esc(c.name)}</b> is now level ${c.level}.`); render();
          const L = +c.level, B = window.Build; if (c.spellAbility && (B.cantripCount(c.className, L) > B.cantripCount(c.className, L - 1) || B.preparedCount(c.className, L, c) > B.preparedCount(c.className, L - 1, c)) && was >= 0) window.Creator.spells(c, sheet => { HERO().char = sheet; render(); });
        });
        toast('This sheet was typed in or imported, so change its level, HP and features under Edit.'); return openEdit();
      case 'pickSpells': return window.Creator.spells(c, sheet => { HERO().char = sheet; render(); });
      case 'packs': return window.Packs.open();
      case 'companion': return openCreatures('companion');
      case 'wildShape': return openCreatures('wild');
      case 'creaturePick': return pickCreature(b.dataset.k);
      case 'fleetStep': log(`<b>Fleet Step</b>: ${esc(c.name || 'Hero')} takes Step of the Wind (Disengage and Dash, jump distance doubled) with no Bonus Action and no Focus Point.`); break;
      case 'nameTog': { const k = b.dataset.k, n = b.dataset.n, xs = c[k] || []; c[k] = xs.includes(n) ? xs.filter(x => x !== n) : xs.concat(n).slice(-(+b.dataset.max || 99)); const e = P(c).list.find(x => x.name === b.dataset.f); if (e) namesAsk(e.name, e.def.use.names); break; }
      case 'castPicked': return castPicked(b.dataset.n);
      case 'stockPick': return stockPick(+b.dataset.i);
      case 'typePicked': { const r = RUN, k = b.dataset.t || (n => { const t = r.types[n - 1]; log(`<b>${esc(r.name)}</b>: rolled ${n} on 1d${r.types.length}: ${esc(t)}.`); return t; })(T.roll(`1d${r.types.length}`).total); return afterClose(() => useFeature(r.name, r.itemId, r.oi, 0, { type: k })); }
      case 'makeGo': return makeGo($('mkWhich').value, ($('mkType') || {}).value || '');
      case 'leaveForm': leaveForm(); break;
      case 'hero': S.active = +b.dataset.i; window.scrollTo(0, 0); break;
      case 'removeHero': if (!confirm(`Remove ${c.name || 'this hero'}? Export first if you want to keep a copy.`)) return;
        S.roster.splice(S.active, 1); if (!S.roster.length) S.roster.push({ char: blankChar(), riders: [] }); S.active = 0; break;
      case 'itemAdd': {
        const n = $('itemName').value.trim(); if (!n) return $('itemName').focus();
        const it = { id: uid(), name: n, qty: Math.max(1, +$('itemQty').value || 1) }; (c.inventory = c.inventory || []).push(it);
        const d = itemDef(it) || {}, base = (d.weapon || {}).base || (d.type === 'staff' && (d.bonus || d.weapon) ? 'Quarterstaff' : '');   // a magic weapon of a known kind (or a staff you fight with) is an attack too
        const row = F.WEAPONS[base] && !(c.weapons || []).some(w => w.name === d.name) ? itemAttack(c, d, base) : '';
        if (d.attune || row) toast(`${row ? `<b>${esc(row)}</b> is now an attack on the Play page. ` : ''}${d.attune ? `<b>${esc(n)}</b> needs attunement: tap Attune to switch it on.` : ''}`); break;
      }
      case 'itemDel': c.inventory = c.inventory.filter(it => it.id != id); undress(c); break;
      case 'shopBuy': {
        const p = T.priceOf($('shopName').value), n = Math.max(1, +$('shopQty').value || 1), cur = c.currency = c.currency || {}; if (!p) { toast('Pick an item from the shop list.'); return $('shopName').focus(); }
        const r = T.buy(+cur.gp || 0, p.name, n); if (!r.ok) return toast(`${n > 1 ? n + ' × ' : ''}${esc(p.name)} costs ${T.coins(r.cost)}. ${esc(c.name || 'This hero')} has ${T.coins(+cur.gp || 0)}.`);
        cur.gp = r.left; const own = (c.inventory = c.inventory || []).find(it => it.name === p.name); if (own) own.qty = (+own.qty || 1) + n; else c.inventory.push({ id: uid(), name: p.name, qty: n });
        const atk = F.WEAPONS[p.name] && !(c.weapons || []).some(w => w.name === p.name) ? itemAttack(c, { name: p.name }, p.name) : '';
        log(`🛒 <b>${esc(c.name || 'Hero')}</b> buys ${n > 1 ? n + ' × ' : ''}${esc(p.name)} for ${T.coins(r.cost)}. ${T.coins(r.left)} left.${atk ? ' It is now an attack on the Play page.' : ''}`); break;
      }
      case 'dtSpend': case 'dtMake': {
        const k = act0 === 'dtMake' ? T.craft($('dtMake').value) : null, cur = c.currency = c.currency || {}, life = c.lifestyle || 'Modest'; if (act0 === 'dtMake' && !k) { toast('Pick something from the list to make.'); return $('dtMake').focus(); }
        const days = k ? k.days : Math.max(1, Math.floor(+$('dtDays').value) || 1), living = Math.round(T.LIFESTYLES[life] * days * 100) / 100, cost = Math.round((living + (k ? k.gp : 0)) * 100) / 100;
        if ((+cur.gp || 0) < cost) return toast(`${days} day${days > 1 ? 's' : ''}${k ? ` making ${esc(k.name)}` : ''} at a ${life} lifestyle costs ${T.coins(cost)}. ${esc(c.name || 'This hero')} has ${T.coins(+cur.gp || 0)}.`);
        cur.gp = Math.round((+cur.gp - cost) * 100) / 100; if (k) { const own = (c.inventory = c.inventory || []).find(it => it.name === k.name); if (own) own.qty = (+own.qty || 1) + 1; else c.inventory.push({ id: uid(), name: k.name, qty: 1 }); }
        Object.assign(S.journal, { day: S.journal.day + days, hour: 8 }); jShown = S.journal.day; ageFx(days * 14400);   // straight to the morning after: the lifestyle feeds you, so supplies are untouched
        log(`🏠 <b>${esc(c.name || 'Hero')}</b> spends ${days} day${days > 1 ? 's' : ''} ${k ? `making ${esc(k.name)} (${T.coins(k.gp)} of materials; needs ${esc(k.needs)})` : 'of downtime'} at a ${life} lifestyle (${T.coins(living)}). It is now day ${S.journal.day}. ${T.coins(cur.gp)} left.`); break;
      }
      case 'itemSell': {
        const it = c.inventory.find(it => it.id == id), gp = T.sellFor(it.name); (c.currency = c.currency || {}).gp = Math.round(((+c.currency.gp || 0) + gp) * 100) / 100;
        if (+it.qty > 1) it.qty = +it.qty - 1; else { c.inventory = c.inventory.filter(x => x !== it); undress(c); }
        log(`🛒 <b>${esc(c.name || 'Hero')}</b> sells ${esc(it.name)} for ${T.coins(gp)}. Now ${T.coins(c.currency.gp)}.`); break;
      }
      case 'addRider': return openRider();
      case 'riderPreset': addRider(T.RIDER_PRESETS[+b.dataset.i]); $('dlg').close(); toast(`Added <b>${esc(T.RIDER_PRESETS[+b.dataset.i].name)}</b>.`); break;
      case 'riderSave': {
        const name = $('rd-name').value.trim(); if (!name) return $('rd-name').focus();
        const dice = $('rd-dice').value.trim(), note = $('rd-note').value.trim(), opts = [];
        if (dice) opts.push({ label: `+${dice} damage`, dice }); if (note) opts.push({ label: note, note });
        if (!opts.length) opts.push({ label: 'Use it', note: name });
        addRider({ name, ask: $('rd-ask').value.trim() || `Use ${name}?`, appliesTo: $('rd-to').value, limit: $('rd-limit').value, pool: Math.max(0, +$('rd-pool').value || 0) || undefined, options: opts });
        $('dlg').close(); break;
      }
      case 'riderDel': HERO().riders = HERO().riders.filter(r => r.id != id); break;
      case 'riderReset': Object.assign(HERO().riders.find(r => r.id == id), { used: false, spent: 0 }); break;
      case 'surprise': surprise = b.dataset.v; break;
      case 'water': S.water = !S.water; log(S.water ? '🌊 <b>Underwater.</b> Melee weapon attacks without a Swim Speed have Disadvantage unless they deal Piercing damage; ranged weapon attacks have Disadvantage and miss beyond normal range; everything has Resistance to Fire damage.' : 'Out of the water.'); break;
      case 'combatStart': startCombat(); break;
      case 'combatEnd': endCombat(); break;
      case 'turnNext': passTurn(); window.scrollTo(0, 0); break;   // whoever's turn it is sits right under the order
      case 'goto': { const k = b.dataset.k;   // from the turn order: a hero's sheet, or an enemy's card opened
        if (k[0] === 'h') { S.active = parseInt(k.slice(1), 10); render(); window.scrollTo(0, 0); return; }
        OPEN.add('f' + k.slice(1)); render(); const el = $('foe-' + k.slice(1)); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); (el.querySelector('summary') || el).focus({ preventScroll: true }); } return; }
      case 'econ': { const x = byKey(b.dataset.k), t = x && turnOf(x), k = b.dataset.t; if (!t) return;
        const max = k === 'action' ? 1 + (+t.extra || 0) : 1; t[k] = (+t[k] || 0) >= max ? max - 1 : (+t[k] || 0) + 1; if (k === 'action' && t[k] < max) t.attacks = 0; break; }
      case 'balance': S.noBalance = !S.noBalance; break;
      case 'showMove': S.showMove = !S.showMove; break;
      // Movement that costs feet: a 5 ft step (10 where each foot costs double), and standing up from Prone for half your Speed.
      case 'step': case 'standUp': { const x = byKey(b.dataset.k); if (!x) return; const t = turnOf(x), up = act === 'standUp', sp = T.NO_MOVE.some(k => (x.conditions || {})[k]) ? 0 : speedOf(x) * (1 + (+t.dash || 0)), n = up ? Math.floor(speedOf(x) / 2) : +b.dataset.n;
        if (!sp || (+t.moved || 0) + n > sp) return toast(`<b>${esc(x.name || 'Hero')}</b> ${up ? "can't stand up" : "can't move that far"}: ${sp ? `${sp - (+t.moved || 0)} ft of movement left, and it costs ${n}` : 'Speed 0'}.`);
        t.moved = (+t.moved || 0) + n; if (up) { delete x.conditions.prone; log(`<b>${esc(x.name || 'Hero')}</b> stands up (${n} ft of movement).`); } break; }
      case 'ride': { const x = byKey(b.dataset.k); if (!x) return; const t = turnOf(x), n = Math.floor(speedOf(x) / 2), sp = T.NO_MOVE.some(k => (x.conditions || {})[k]) ? 0 : speedOf(x) * (1 + (+t.dash || 0)), on = b.dataset.v;
        if (!sp || (+t.moved || 0) + n > sp) return toast(`<b>${esc(x.name || 'Hero')}</b> can't ${on ? 'mount' : 'dismount'}: it costs ${n} ft of movement and ${sp ? `${sp - (+t.moved || 0)} ft is left` : 'their Speed is 0'}.`);
        t.moved = (+t.moved || 0) + n;
        if (on) { x.mount = on; const m = mountOf(x); if (m) m.init = x.init; log(`🐎 <b>${esc(x.name || 'Hero')}</b> mounts ${esc(on)} (${n} ft of movement). Controlled, it acts on ${esc(x.name || 'the rider')}'s Initiative, moves as directed and can only Dash, Disengage or Dodge.`); }
        else { log(`<b>${esc(x.name || 'Hero')}</b> dismounts (${n} ft of movement).`); delete x.mount; } break; }
      case 'rideFall': { const x = byKey(b.dataset.k); if (!x) return; const off = why => { delete x.mount; if (!heroCondImmune(x).includes('prone')) (x.conditions = x.conditions || {}).prone = true; log(`<b>${esc(x.name || 'Hero')}</b> ${why}: off the mount and Prone within 5 ft of it.`); };
        if (b.dataset.v === 'mount') { if (T.spendTurn(turnOf(x), 'reaction', { conds: x.conditions }).ok) { delete x.mount; log(`<b>${esc(x.name || 'Hero')}</b>'s mount is knocked Prone: a Reaction to dismount and land standing.`); } else off('has no Reaction as the mount falls'); break; }
        const i = S.roster.findIndex(h => h.char === x); S.active = i; const p = P(x);
        if (auto()) { const r = HS.save(x, p, env(), 'dex', 10); log(`<b>${esc(x.name || 'Hero')}</b> DEX save to stay mounted: ${r.auto ? esc(r.auto) : `${r.total} (${r.text})`} vs DC 10, ${r.ok ? 'stays on' : 'fails'}.${noteHtml([r.note])}`); if (!r.ok) off('falls'); break; }
        d20Test('Stay mounted: DEX save', saveOf(x, p, 'dex'), adv(p, 'save_dex'), 'save', { ability: 'dex' }); R.dc = '10'; R.once = true; R.then = tot => { if (tot < 10) { off('falls'); render(); } }; return renderRoll(); }
      case 'dash': { const x = byKey(b.dataset.k); if (!x || !payTurn(x, 'action', 'Dash')) return; turnOf(x).dash++; turnOf(x).attacks = 0; log(`<b>${esc(x.name || 'Hero')}</b> takes the Dash action.`); break; }
      case 'endTurn': if (S.combat) { passTurn(); window.scrollTo(0, 0); break; } T.resetRiders(HERO().riders, 'turn'); fxEndBy(c);
        { const p = P(c), ended = HS.onTurnEnd(c, p, env()).concat(condEndOfTurn(c)); S.round++; c.fxOn = (c.fxOn || []).filter(n => ((p.list.find(e => e.name === n) || { def: {} }).def.toggle || {}).endsOn !== 'nextTurn');
          const next = HS.onTurnStart(c, P(c), env()).concat(fxTick(), ...S.enemies.map(e => turnTraits(e, true))); log(`<b>End of turn.</b> Round ${S.round}.${noteHtml(ended.concat(next))}`); toast(`Turn over: once-a-turn features are ready again.${noteHtml(ended.concat(next))}`); } break;
      case 'attack': return openAttack(c.weapons.find(w => w.id == id));
      case 'cast': return openCast(c.spells.find(x => x.id == id));
      case 'concEnd': endConcentration(c); break;
      case 'addSpell': return openSpell();
      case 'spellSave': {
        const name = $('sp-name').value.trim(); if (!name) return $('sp-name').focus();
        const sp = { id: uid(), name, level: +$('sp-level').value || 0 }, known = E.findSpell && E.findSpell(name);
        if (known) sp.level = known.level;   // a spell the app knows brings its own rules
        else sp.custom = { kind: $('sp-kind').value, dice: $('sp-dice').value.trim(), type: $('sp-type').value.trim(), half: $('sp-half').checked, conc: $('sp-conc').checked, text: $('sp-text').value.trim() };
        (c.spells = c.spells || []).push(sp); $('dlg').close(); break;
      }
      case 'spellDel': c.spells = c.spells.filter(x => x.id != A.sp.id); $('dlg').close(); break;
      case 'castCreature': return castCreature();
      case 'featSummon': return featSummon(b.dataset.k);   // a feature's creature (Primal Companion)
      case 'castNow': { pay(); const xs = castExtras(); const msg = `<b>${esc(A.sp.name)}</b> is cast.${noteHtml(xs)}`; if (xs.length) log(msg); toast(msg); A.castDone = msg; renderAttack(); render(); if (A.def && !A.def.shape && summons(A.def)) castCreature(); return; }   // a summoning spell brings its creature at once
      case 'castTo': { const i = +id, mx = +b.dataset.max || 99;
        A.multi = A.multi.includes(i) ? A.multi.filter(x => x !== i) : A.multi.concat(i).slice(-mx); A.targetId = A.multi[0] || ''; return renderAttack(); }
      case 'meta': { const nm = b.dataset.n, on = hasMeta(nm); A.meta = (A.meta || []).filter(x => x !== nm); if (!on) A.meta = A.meta.concat(nm).slice(-metaMax(c));
        if (nm === 'Transmuted Spell' && !on) A.transmute = A.transmute || TRANSMUTE[0];
        // Quickened Spell: a Bonus Action in place of the action already counted
        const q = hasMeta('Quickened Spell'); if (S.combat && A.ec && q !== !!A.quick && castKind(A.def) === 'action') { A.ec.x.econ = Object.assign({}, A.ec.was); if (!payTurn(c, q ? 'bonus' : 'action', `cast ${A.sp.name}`)) { A.meta = A.meta.filter(x => x !== 'Quickened Spell'); payTurn(c, 'action', `cast ${A.sp.name}`); } A.quick = hasMeta('Quickened Spell'); }
        return renderAttack(); }
      case 'fxTo': { const i = +b.dataset.i, mx = +b.dataset.max || 1; A.fxTo = A.fxTo.includes(i) ? A.fxTo.filter(x => x !== i) : A.fxTo.concat(i).slice(-mx); return renderAttack(); }
      case 'msv': A.msaves[+id] = b.dataset.v; return renderAttack();
      case 'saveAll': {   // each target's save: its bonus, Magic Resistance, Bane, then Legendary Resistance
        pay(); const n = atkNow(), ab = A.def.save, lines = [];
        A.multi.forEach(i => { const t = S.enemies.find(e => e.id == i), m = monOf(t); if (!t) return;
          const bonus = (m ? ((m.saves || {})[ab] != null ? +m.saves[ab] : T.mod(m.abilities[ab])) : 0) + (ab === 'dex' && COVER[A.cover] || 0), mr = A.sp && !A.sp.feature && (hasTrait(m, 'Magic Resistance') ? 'Magic Resistance' : T.foeMagicAdv(m, ab));
          const hi = (hasMeta('Heightened Spell') && i == A.multi[0]) || foeDis(t), r = T.rollD20(bonus, mr && !hi ? 'adv' : hi && !mr ? 'dis' : 'normal'), x = fxDice(foeFx(t, 'saveBonusDice')), tot = r.total + x.total;   // Heightened Spell: the first target picked
          let v = tot >= n.dc ? 'saved' : 'fail', lr = false; if (v === 'fail' && lrLeft(t) && auto() && ((A.def && A.def.condition) || n.parts.reduce((s2, q) => s2 + avgOf(q.dice), 0) >= +t.hp / 4)) { foeSpend(t, lrKey(t)); v = 'saved'; lr = true; }
          A.msaves[i] = v; lines.push(`${esc(t.name)} ${ABN[ab]} save <b>${tot}</b> <span class="muted">(d20 ${r.rolls.join('/')} ${T.sign(bonus)}${x.text ? ', ' + esc(x.text) : ''}${mr ? ', ' + esc(mr) : ''}${hi ? (hasMeta('Heightened Spell') ? ', Heightened Spell: Disadvantage' : ', Disadvantage') : ''})</span> ${v === 'saved' ? 'saved' : 'failed'}${lr ? ' (Legendary Resistance)' : ''}`); });
        A.outcome = 'multi'; A.rollText = `DC ${n.dc}<br>${lines.join('<br>')}`; log(`<b>${esc(n.name)}</b>: ${A.rollText}`); spellLands(); return renderAttack();
      }
      case 'castAgain': { const sp = (c.spells || []).find(x => x.name === c.concentrating); if (!sp) return; openCast(sp); if (!A) return; A.paid = true; A.slot = +c.concSlot || A.lvl; A.free = false; A.choice = c.concChoice || A.choice; log(`<b>${esc(sp.name)}</b> again (no slot: it is still going).`); return renderAttack(); }
      case 'slotForce': A.force = true; log(`${esc(c.name || 'Hero')} spends a second spell slot this turn (your ruling).`); return renderAttack();
      case 'secondTarget': { A.second = true; A.dmgDone = false; A.outcome = null; A.rollText = ''; A.killed = false;
        if (atkNow().kind === 'heal') A.ally = (+A.ally + 1) % S.roster.length; else { const o = S.enemies.find(e => e.hp > 0 && e.id != A.targetId); A.targetId = o ? o.id : A.targetId; }
        log(`<b>${esc(A.sp.name)}</b>: a second target (Words of Creation).`); return renderAttack(); }
      case 'nextHit': A.hit++; A.outcome = null; A.dmgDone = false; A.rollText = ''; return renderAttack();
      case 'saveRoll': {
        pay(); const n = atkNow(), ab = A.def.save, bonus = +((n.m.saves || {})[ab] != null ? n.m.saves[ab] : T.mod(n.m.abilities[ab])) + (ab === 'dex' && COVER[A.cover] || 0);
        const mr = A.sp && !A.sp.feature && hasTrait(n.m, 'Magic Resistance'), hi = hasMeta('Heightened Spell') || foeDis(targetNow()), r = T.rollD20(bonus, mr && !hi ? 'adv' : hi && !mr ? 'dis' : 'normal'), fx = fxDice(foeFx(targetNow(), 'saveBonusDice')); r.total += fx.total;   // Heightened Spell: Disadvantage
        A.outcome = r.total >= n.dc ? 'saved' : 'fail';
        A.rollText = `${ABN[ab]} save <b>${r.total}</b> <span class="muted">(d20 ${r.rolls.join('/')} ${T.sign(bonus)}${fx.text ? ', ' + esc(fx.text) : ''}${mr ? ', Magic Resistance: Advantage' : ''}${hi ? (hasMeta('Heightened Spell') ? ', Heightened Spell: Disadvantage' : ', Disadvantage') : ''}) vs DC ${n.dc}</span>`;
        if (A.outcome === 'fail' && legendaryResist(targetNow(), n)) { A.outcome = 'saved'; A.rollText += ` <b>Legendary Resistance</b>: it succeeds instead (${lrLeft(targetNow())} left).`; }
        spellLands();
        log(`<b>${esc(n.name)}</b> on ${esc(targetNow().name)}: ${A.rollText} ${A.outcome === 'saved' ? 'saved' : 'failed'}`);
        return renderAttack();
      }
      case 'adv': if (R) { R.adv = b.dataset.v; return renderRoll(); } A.adv = b.dataset.v; return renderAttack();
      case 'rollDc': R.dc = R.dc == b.dataset.v ? '' : b.dataset.v; return renderRoll();
      case 'rollGo': return rollGo();
      case 'atkRoll': {
        pay(); shoot(); unhide(c, 'an attack'); helpUsed(c, 'attack'); const n = atkNow(), bonus = n.bonus - ((A.cond || {}).penalty || 0), r0 = T.rollD20(bonus, A.adv), t = targetNow();   // penalty: Exhaustion and cover
        const fx = fxDice(P(c).d20Dice('attack').concat(extraFx(A.extra))); r0.total += fx.total;   // Bless and the extra modifier go in before the features see the total, as in every roll
        const r = t ? HS.onD20(c, P(c), env(), 'attack', r0, { dc: +t.ac, spell: !!A.sp }) : Object.assign({ note: '' }, r0);   // Peerless Aim, Lucky...
        A.nat = r.nat; A.outcome = r.forceHit && r.nat < n.crit ? 'hit' : T.attackOutcome(r.nat, r.total, t ? t.ac : null, n.crit);
        A.rollText = `Attack <b>${r.total}</b> <span class="muted">(d20 ${r0.rolls.join('/')} ${T.sign(bonus)}${fx.text ? ', ' + esc(fx.text) : ''})</span>${noteHtml([r.note])}`;
        // its Parry or Shield reaction, once a round, when that turns this hit into a miss; then a hit within 5 ft of a Paralyzed foe is a crit
        const py = t && A.outcome === 'hit' && T.foeParry(monOf(t));
        if (py && !(py.melee && rangedNow()) && r.total < +t.ac + py.n && (S.combat ? T.spendTurn(turnOf(t), 'reaction', { conds: t.conditions }).ok : t.reactRound !== S.round)) { t.reactRound = S.round; A.outcome = 'miss'; A.rollText += ` <b>${esc(t.name)}: ${esc(py.name)}</b> (+${py.n} AC, its Reaction): it misses.`; }
        if (A.outcome === 'hit' && (A.cond || {}).autoCrit) A.outcome = 'crit';
        log(`<b>${esc(n.name)}</b>${t ? ` vs ${esc(t.name)}` : ''}: ${A.rollText} ${A.outcome}`);
        if (A.outcome === 'miss') graze(); else spellLands();
        return renderAttack();
      }
      case 'atkSet': pay(); if (['hit', 'miss', 'crit'].includes(b.dataset.v) && (A.w || (A.def && A.def.attack))) { shoot(); unhide(c, 'an attack'); helpUsed(c, 'attack'); } A.outcome = b.dataset.v; if (A.outcome === 'miss') { log(`<b>${esc((A.w || A.sp).name)}</b> misses.`); graze(); } else spellLands(); return renderAttack();
      case 'pick': {   // one option per rider; a rider with multi (Improved Cunning Strike) takes up to that many
        const i = +b.dataset.i, had = A.picks.some(p => p.id == id && p.i === i), r = HERO().riders.find(x => x.id == id) || {};
        const mine = A.picks.filter(p => p.id == id && p.i !== i);
        A.picks = A.picks.filter(p => p.id != id).concat(r.multi ? mine.slice(-(r.multi - 1) || mine.length) : []); if (!had) A.picks.push({ id: +id, i });
        return renderAttack();
      }
      case 'seek': { const u = metaPay(c, ['Seeking Spell']); if (!u.length) return; A.sought = true; A.outcome = null; A.rollText = ''; log(`<b>${esc(A.sp.name)}</b>: Seeking Spell (${esc(u[0])}), the attack is rolled again.`); return renderAttack(); }
      case 'dmgRoll': {
        const dm = P(c).of('dieMax'), mx = x => dm.some(f => String(x.type || '').toLowerCase() === String(f.dtype || '').toLowerCase());   // dieMax { dtype }: damage dice of that type at their maximum (Boon of Poison Mastery)
        const cm = A.outcome === 'crit' && A.w ? Math.max(2, ...P(c).of('critDice').map(f => +f.value || 2)) : 2;   // critDice: a weapon crit rolls the dice this many times (Savor the Sting)
        const rolls = atkNow().parts.map(x => ({ ...T.roll(mx(x) ? String(F.diceMax(x.dice)) : x.dice, { crit: A.outcome === 'crit' ? cm : false }), label: x.label }));
        // dieFloor { value, slot, label }: dice under the value count as it (a slot spell's: Boon of Erupting Spellpower; label: 'Sneak Attack')
        P(c).of('dieFloor').forEach(fl => rolls.forEach((r, i) => { if (fl.label ? new RegExp(fl.label, 'i').test(r.label || '') : A.sp && !A.sp.feature && (!fl.slot || A.slot > 0)) { const x = T.floorDice(r, +fl.value || 1); if (x.n) rolls[i] = Object.assign({}, r, { total: x.total, text: `${x.text} (${fl.src || 'floor'})` }); } }));
        { const ps = atkNow().parts; P(c).of('rerollOnes').forEach(f => rolls.forEach((r, i) => {   // rerollOnes { dtype }: a spell's dice of that type that roll 1 are rolled again (Flames of Phlegethos)
          if (!A.sp || A.sp.feature || (f.dtype && String((ps[i] || {}).type || '').toLowerCase() !== f.dtype)) return; const x = T.rerollLow(r, 99, Math.random, 1); if (x.n) rolls[i] = Object.assign({}, r, { total: x.total, text: `${x.text} (${f.src || 'reroll 1s'})` }); })); }
        if ($('mmEmp') && $('mmEmp').checked && metaPay(c, ['Empowered Spell']).length) { let k = Math.max(1, P(c).mods.cha);   // Empowered Spell: the low dice again, up to CHA modifier of them
          rolls.forEach((r, i) => { if (k <= 0) return; const x = T.rerollLow(r, k); k -= x.n; rolls[i] = Object.assign({}, r, { total: x.total, text: x.text + (x.n ? ' (Empowered)' : '') }); }); }
        { const i = rolls.reduce((b, r, j) => { const w = T.worstDie(r), bw = b < 0 ? null : T.worstDie(rolls[b]); return w && (!bw || w.v / w.d < bw.v / bw.d) ? j : b; }, -1); if (i >= 0) rolls[i] = heroicDie(c, rolls[i], rolls[i].label); }
        A.pierce = false; P(c).of('maxDie').filter(f => f.on === 'spell' ? A.sp : A.w).forEach(f => rolls.forEach((r, i) => {   // maxDie { explode: 'once' | 'all', pierce }: a die at its highest value (Anointed Blade, Soul of Cinder)
          const tops = [...r.text.matchAll(/\d+d(\d+)\[([\d,]+)\]/g)].flatMap(m => m[2].split(',').filter(v => +v === +m[1]).map(() => +m[1]));
          if (tops.length && f.pierce) A.pierce = f.src || true;
          if (f.explode) { let more = tops, add = 0, guard = 20; const xs = []; while (more.length && guard--) { const rr = more.map(d => T.roll(`1d${d}`).total); add += rr.reduce((a2, v) => a2 + v, 0); xs.push(...rr); more = f.explode === 'all' ? rr.filter((v, j) => v === more[j]) : []; }
            if (xs.length) rolls[i] = Object.assign({}, r, { total: r.total + add, text: `${r.text} +[${xs.join(',')}] (${f.src || 'highest die'})` }); }
        }));
        const done = finishDamage(rolls.reduce((s, r) => s + r.total, 0), rolls.map(r => `${esc(r.label)} ${r.text}`).join('; ') + (A.pierce ? `; ${esc(A.pierce === true ? 'a highest die' : A.pierce)}: ignores Resistance and Immunity` : ''), rolls[0], rolls.map((r, i) => ({ amount: r.total, type: atkNow().parts[i].type })));
        if (A) A.pierce = false; return done;
      }
      case 'dmgEnter': {
        const ins = [...document.querySelectorAll('#dlgBody [data-dtype]')];
        if (ins.length) { if ($('mmEmp') && $('mmEmp').checked) metaPay(c, ['Empowered Spell']); const parts = ins.map(x => ({ amount: Math.max(0, parseInt(x.value, 10) || 0), type: x.dataset.dtype })); return finishDamage(parts.reduce((n, x) => n + x.amount, 0), 'rolled by you', null, parts); }
        const n = parseInt($('dmgIn').value, 10); if (isNaN(n)) return $('dmgIn').focus(); if ($('mmEmp') && $('mmEmp').checked) metaPay(c, ['Empowered Spell']); return finishDamage(Math.max(0, n), 'rolled by you');
      }
      case 'objAdd': { const e = T.makeObject($('foeName').value.trim(), $('objMat').value, $('objSize').value, $('objTough').checked, uid()); e.script = 'scripted'; S.enemies.push(e); log(`<b>${esc(e.name)}</b>: AC ${e.ac}, ${e.hp} HP. ${esc(e.notes)}`); break; }
      case 'foeAdd': {
        const name = $('foeName').value.trim(); if (!name) return $('foeName').focus();
        const key = Object.keys(MONSTERS).find(k => MONSTERS[k].name.toLowerCase() === name.toLowerCase());
        const mon = key ? { ...MONSTERS[key], key } : null; const n = Math.max(1, Math.min(12, +$('foeCount').value || 1));
        for (let i = 0; i < n; i++) {
          const e = T.makeEnemy(mon, n > 1 ? `${mon ? mon.name : name} ${i + 1}` : (mon ? mon.name : name), uid() + i);
          if (!mon) { e.hp = e.maxHp = +$('foeHP').value || 10; e.ac = +$('foeAC').value || 10; }
          S.enemies.push(e);
          if (S.combat) { const same = S.enemies.find(x => x !== e && x.key && x.key === e.key && x.init != null); e.init = same ? same.init : T.rollD20(mon ? +mon.initBonus || 0 : 0).total; e.econ = T.freshTurn(); log(`<b>${esc(e.name)}</b> joins the fight: initiative ${e.init}.`); }
        }
        break;
      }
      case 'foeDel': S.enemies = S.enemies.filter(e => e.id != id); break;
      case 'clearDown': S.enemies = S.enemies.filter(e => e.hp > 0 && !e.out); break;
      case 'foeSuggest': suggest(S.enemies.find(x => x.id == id)); break;
      case 'foeAsk': { const e = S.enemies.find(x => x.id == id), k = e.ask; delete e.ask;
        if (b.dataset.v === 'no') { MI().stay(e.id); log(`<b>${esc(e.name)}</b> fights on (your ruling).`); break; }
        e.out = k; log(`<b>${esc(e.name)}</b> ${k === 'fled' ? 'flees' : 'surrenders'}: it is out of the fight.`); if (S.combat && S.combat.cur === keyOf(e)) passTurn(); break; }
      case 'foeOut': { const e = S.enemies.find(x => x.id == id), v = b.dataset.v; if (e.out === v) { delete e.out; break; }
        e.out = v; log(`<b>${esc(e.name)}</b> ${v === 'fled' ? 'flees' : 'surrenders'}: it is out of the fight.`);
        if (S.combat && S.combat.cur === keyOf(e)) passTurn(); break; }
      case 'foeHp': {
        const e = S.enemies.find(x => x.id == id), n = Math.max(0, parseInt($('amt-' + id).value, 10) || 0); if (!n) return;
        if (b.dataset.dir === 'dmg') { const d = damageFoe(e, [{ amount: n, type: ($('ft-' + id) || {}).value || '' }]); log(`<b>${esc(e.name)}</b> takes ${d.total}${d.total !== n ? ` (of ${n})` : ''} → ${e.hp}/${e.maxHp}${noteHtml(d.notes)}`); if (d.notes.length) toast(d.notes.map(esc).join('<br>')); }
        else if (b.dataset.dir === 'temp') { e.tempHp = Math.max(+e.tempHp || 0, n); log(`<b>${esc(e.name)}</b> has ${n} Temporary HP.`); }
        else { T.applyHeal(e, n); log(`<b>${esc(e.name)}</b> heals ${n} → ${e.hp}/${e.maxHp}`); }
        break;
      }
      case 'foeUse': {   // an entry of the stat block: roll it against the party, or spend a limited use and log it
        const e = S.enemies.find(x => x.id == id), sec = b.dataset.sec, i = +b.dataset.i, a = monOf(e)[sec][i], cost = sec === 'legendaryActions' ? T.legendaryCost(a) : 0, ec = ecSnap(e);
        if (!payTurn(e, SEC_ACT[sec], `use ${a.name}`)) return;
        if (attackish(a)) return openFoe(e, a, { key: sec + i, legend: cost, ec });
        // "makes one Rend attack", "uses Spellcasting to cast Fear", "makes one weapon attack": that attack or spell, paid by this entry
        const m = monOf(e), ref = !/^Spellcasting/.test(a.name) && T.foeRef(m, a), sa = ref && ref.spell && spellcastingOf(m) && foeSpell(e, spellcastingOf(m), ref.spell);
        if (sa) return openFoe(e, sa, { key: sec + i, legend: cost, ec });
        if (ref && ref.i != null) { const j = ref.i < 0 ? m.actions.findIndex((x, n) => x.name !== 'Multiattack' && attackish(x) && !foeSpent(e, x, 'actions' + n)) : ref.i;
          if (j >= 0) return openFoe(e, m.actions[j], { key: sec + i, legend: cost, plan: [j], k: 0, ec }); }   // the chips swap in another attack ("one Claw or Tail attack")
        if (T.foeLimit(a)) foeSpend(e, sec + i); if (cost) e.legendUsed = (+e.legendUsed || 0) + cost;
        log(`<b>${esc(e.name)}</b> uses ${esc(a.name)}.${cost ? ` <span class="muted">(${legendLeft(e)} legendary actions left)</span>` : ''}`); break;
      }
      case 'foeMulti': {
        const e = S.enemies.find(x => x.id == id), m = monOf(e), first = m.actions.findIndex((x, n) => x.name !== 'Multiattack' && attackish(x) && !foeSpent(e, x, 'actions' + n)); if (first < 0) return toast('No attacks to roll.');
        const ec = ecSnap(e); if (!payTurn(e, 'action', 'use Multiattack')) return;
        const plan = T.multiattack(m).map(i => (i < 0 ? first : i)); if (!plan.length) plan.push(first);
        return openFoe(e, m.actions[plan[0]], { plan, k: 0, key: 'actions' + plan[0], ec });
      }
      case 'foeCast': {
        const e = S.enemies.find(x => x.id == id), k = b.dataset.k, sec = k.replace(/\d+$/, ''), a = monOf(e)[sec][+k.match(/\d+$/)[0]], g = T.castGroups(a.text)[+b.dataset.g], gk = castKey(k, b.dataset.g, b.dataset.s);
        if (g.n && foeUsed(e, gk) >= g.n) return toast('No uses left today.');
        const ec = ecSnap(e), sd = E.findSpell && E.findSpell(b.dataset.s.replace(/\s*\(.*\)$/, ''));
        if (!payTurn(e, sd && sd.castTime !== 'action' ? castKind(sd) : SEC_ACT[sec], `cast ${b.dataset.s}`)) return;
        const sa = foeSpell(e, a, b.dataset.s); if (sa) return openFoe(e, sa, { cast: g.n ? gk : '', ec });
        if (g.n) foeSpend(e, gk); log(`<b>${esc(e.name)}</b> casts ${esc(b.dataset.s)}.`); break;
      }
      case 'foeTurn': foeTurn(S.enemies.find(x => x.id == id)); break;
      case 'foeInit': if (!S.enemies.length) return; foeInit(surprise === 'enemies'); break;
      case 'foeRecharge': { const e = S.enemies.find(x => x.id == id); e.uses[b.dataset.k] = 0; log(`<b>${esc(e.name)}</b>: ${esc(b.dataset.n || 'it')} recharged.`); break; }
      case 'foeCondT': { const e = S.enemies.find(x => x.id == id), k = b.dataset.c; e.conditions = e.conditions || {}; if (e.conditions[k]) { T.condDrop(e, x => x.k === k); delete e.conditions[k]; } else T.condAdd(e, { k });   // by hand: on is one more source, off ends them all
        if (k === 'grappled') delete e.grab; break; }
      case 'foeEscape': { const e = S.enemies.find(x => x.id == id), g = e.grab, bonus = monCheck(monOf(e), ['str', 'dex']); if (!g || !payTurn(e, 'action', 'escape the grapple')) return;
        if (!auto()) { toast(`<b>${esc(e.name)}</b> tries to escape: roll Athletics or Acrobatics, <b>d20 ${T.sign(bonus)}</b>, against DC ${g.dc}. If it succeeds, untick grappled on its card.`); break; }
        const r = T.rollD20(bonus), ok = r.total >= g.dc; if (ok) { T.condDrop(e, x => x.k === 'grappled' && /grapple$/.test(x.src)); delete e.grab; }
        log(`<b>${esc(e.name)}</b> tries to escape ${esc(g.by)}'s grapple: ${r.total} <span class="muted">(d20 ${r.rolls.join('/')} ${T.sign(bonus)})</span> vs DC ${g.dc}, ${ok ? 'free' : 'still grappled'}.`); break; }
      case 'condEscape': { const x = (c.condFx || []).find(y => y.id == id), dc = x && +((/(?:escape|Athletics) DC (\d+)/i.exec(x.src) || [])[1]), ec = ecSnap(c), k = /Athletics/.test(x.src) || skillBonus(c, P(c), 'athletics') >= skillBonus(c, P(c), 'acrobatics') ? 'athletics' : 'acrobatics';
        if (!dc || !payTurn(c, 'action', 'escape')) return; skillCheck(k, dc, `Escape ${x.src.split(',')[0]}`); R.ec = ec; R.once = true;
        R.then = total => { if (total >= dc) { T.condDrop(c, y => y === x); log(`${esc(c.name || 'Hero')} is free of ${esc(x.src.split(',')[0])}.`); } }; return; }
      case 'foeSwap': { const i = +b.dataset.i; FA.a = monOf(foeNow()).actions[i]; FA.plan[FA.k] = i; FA.key = FA.legend != null && FA.plan.length === 1 ? FA.key : 'actions' + i; FA.extra = []; FA.trx = []; FA.alt = false; return renderFoe(); }
      case 'foeNext': { const k = FA.k + 1, i = FA.plan[k]; return openFoe(foeNow(), monOf(foeNow()).actions[i], { plan: FA.plan, k, to: FA.to.slice(0, 1), key: 'actions' + i }); }
      case 'foeTo': { const i = +b.dataset.t; FA.to = FA.to.includes(i) ? FA.to.filter(x => x !== i) : FA.to.concat(i); return renderFoe(); }
      case 'foeExtra': { const i = +b.dataset.i; FA.extra = FA.extra.includes(i) ? FA.extra.filter(x => x !== i) : FA.extra.concat(i); return renderFoe(); }
      case 'foeAlt': FA.alt = !FA.alt; return renderFoe();
      case 'foeTrx': { const i = +b.dataset.i; FA.trx = FA.trx.includes(i) ? FA.trx.filter(x => x !== i) : FA.trx.concat(i); return renderFoe(); }
      case 'foeSwapCast': { const e = foeNow(), sa = foeSpell(e, spellcastingOf(monOf(e)), b.dataset.s); if (!sa) return toast(`${esc(b.dataset.s)}: cast it by hand.`); FA.a = sa; FA.key = ''; FA.extra = []; FA.trx = []; FA.alt = false; return renderFoe(); }
      case 'foeAdv': FA.adv = b.dataset.v; return renderFoe();
      case 'foeAtk': {
        foeCommit(); const a = FA.a, t = chOf(FA.to[0]), ac = P(t).ac + (COVER[FA.cover] || 0), r = T.rollD20(a.toHit, FA.adv), fx = fxDice(foeFx(foeNow(), 'attackBonusDice')); r.total += fx.total;
        FA.outcome = r.nat === 20 || (FA.autoCrit && r.nat !== 1 && r.total >= ac) ? (P(t).of('noCrit').length ? 'hit' : 'crit') : r.nat === 1 || r.total < ac ? 'miss' : 'hit';
        FA.text = `Attack on ${esc(t.name || 'Hero')}: <b>${r.total}</b> <span class="muted">(d20 ${r.rolls.join('/')} ${T.sign(a.toHit)}${fx.text ? ', ' + esc(fx.text) : ''}) vs AC ${ac}</span> <b class="${FA.outcome}">${{ hit: 'Hit!', crit: 'Critical hit!', miss: 'Miss' }[FA.outcome]}</b>`;
        log(`<b>${esc(foeNow().name)}</b> ${esc(a.name)}: ${FA.text}`); return renderFoe();
      }
      case 'foeSet': {
        foeCommit(); FA.outcome = b.dataset.v; const a = FA.a;
        FA.text = FA.outcome === 'saves' ? FA.to.map(i => `${esc(chOf(i).name || 'Hero')} ${FA.saves[i] === 'saved' ? 'saved' : 'failed'}`).join(', ')
          : `${FA.to.length && (a.toHit != null || (a.damage || []).length) ? `On ${esc(chOf(FA.to[0]).name || 'Hero')}: ` : ''}<b class="${FA.outcome}">${{ hit: a.toHit != null ? 'Hit!' : 'Done.', crit: 'Critical hit!', miss: 'Miss' }[FA.outcome]}</b>`;
        log(`<b>${esc(foeNow().name)}</b> ${esc(a.name)}: ${FA.text}`); return renderFoe();
      }
      case 'foeSv': FA.saves[+b.dataset.t] = b.dataset.v; return renderFoe();
      case 'foeSaves': {   // each target's save: its bonus, aura, Advantage (Magic Resistance-like features, "save against" Advantage) and rerolls
        foeCommit(); const a = FA.a, ab = a.save.abil, dc = a.save.dc, lines = [];
        FA.to.forEach(i => { const ch = chOf(i), r = HS.save(ch, P(ch), env(), ab, dc, { vs: a.conditions, plus: ab === 'dex' ? COVER[FA.cover] : 0 });
          FA.saves[i] = r.ok ? 'saved' : 'fail';
          lines.push(`${esc(ch.name || 'Hero')} ${ABN[ab]} save ${r.auto ? '' : `<b>${r.total}</b> `}<span class="muted">(${esc(r.text)})</span> ${r.ok ? 'saved' : 'failed'}${noteHtml([r.note])}`); });
        FA.outcome = 'saves'; FA.text = `DC ${dc}<br>${lines.join('<br>')}`; log(`<b>${esc(foeNow().name)}</b> ${esc(a.name)}: ${FA.text}`); return renderFoe();
      }
      case 'foeDmg': {
        const rolls = foeParts().map(d => Object.assign(T.roll(d.dice, { crit: FA.outcome === 'crit' }), { type: d.type }));
        return foeDamage(rolls.map(r => ({ amount: r.total, type: r.type })), rolls.map(r => `${r.total} ${r.type} (${r.text})`).join(' + '));
      }
      case 'foeDmgIn': {
        const ins = [...document.querySelectorAll('#dlgBody [data-dtype]')], one = $('foeDmgIn'), dm = foeParts();
        const parts = ins.length ? ins.map(x => ({ amount: Math.max(0, parseInt(x.value, 10) || 0), type: x.dataset.dtype })) : [{ amount: Math.max(0, parseInt(one.value, 10) || 0), type: (dm[0] || {}).type || '' }];
        if (!parts.some(x => x.amount)) return (one || ins[0]).focus();
        return foeDamage(parts, `${parts.reduce((n, x) => n + x.amount, 0)} rolled by you`);
      }
      case 'foeOhs': {
        const i = +b.dataset.t, ch = chOf(i), oh = FA.a.onHitSave, r = HS.save(ch, P(ch), env(), oh.abil, oh.dc, { vs: FA.a.conditions });
        FA.ohs[i] = r.ok ? 'saved' : 'fail';
        let msg = `${esc(ch.name || 'Hero')} ${ABN[oh.abil]} save against ${esc(FA.a.name)}: ${r.auto ? '' : `<b>${r.total}</b> `}<span class="muted">(${esc(r.text)})</span> vs DC ${oh.dc}, ${r.ok ? 'saved' : 'failed'}${noteHtml([r.note])}`;
        const od = T.ohsDamage(FA.a);   // "Failure: 10 (3d6) Poison damage. Success: Half damage."
        if (od && (!r.ok || od.half)) { const q = T.roll(od.dice), d = HS.takeDamage(ch, P(ch), env(), [{ amount: r.ok ? Math.floor(q.total / 2) : q.total, type: od.type }], { source: HS.targetOf(foeNow(), MONSTERS) });
          msg += `, takes <b>${d.total}</b> ${esc(od.type)} (${esc(od.dice)}${r.ok ? ', half' : ''}) → ${ch.hp}/${ch.maxHp}${+ch.hp === 0 ? ' <b>Down!</b>' : ''}${noteHtml(d.notes)}`; if (d.total) concentrationSave(ch, d.total); render(); }
        FA.text += `<br>${msg}`; log(msg); return renderFoe();
      }
      case 'foeOhSet': FA.ohs[+b.dataset.t] = b.dataset.v; return renderFoe();
      case 'foeCond': {
        const ch = chOf(+b.dataset.t), k = b.dataset.c; T.condAdd(ch, { k, src: FA.a.name + (FA.a.escapeDC ? `, escape DC ${FA.a.escapeDC}` : '') });
        log(`${esc(ch.name || 'Hero')} is <b>${esc(k)}</b> (${esc(FA.a.name)})${FA.a.escapeDC ? `: escape DC ${FA.a.escapeDC}` : ''}.`); renderFoe(); break;
      }
      case 'lrUse': { const t = targetNow(); foeSpend(t, lrKey(t)); A.outcome = 'saved';
        T.CONDITIONS.filter(k => new RegExp(`\\b${k}\\b`, 'i').test((A.def || {}).condition || '')).forEach(() => T.condDrop(t, x => x.src === A.def.name));   // the condition it just took doesn't land
        A.rollText = (A.rollText || '') + ` Legendary Resistance: it succeeds instead (${lrLeft(t)} left).`; log(`<b>${esc(t.name)}</b> uses Legendary Resistance.`); return renderAttack(); }
      case 'clearLog': S.log = []; break;
      case 'notesToJournal': { const t = String(c.notes || '').trim(); if (!t) return; jAdd('story', t); c.notes = ''; toast(`Added to the journal, day ${S.journal.day}.`); break; }
      case 'jNextDay': pass('morning'); break;
      case 'jHour': pass(1); break;
      case 'jBackDay': { const J = S.journal; if (J.day <= 1) return; J.day -= 1; jShown = J.day; log(`📅 The clock goes back to <b>day ${J.day}</b>.`); break; }   // a correction: nothing that happened is undone
      case 'jKind': jF.kind = b.dataset.k; break;
      case 'jAddStory': { const t = ($('jStory').value || '').trim(); if (!t) return; jDirty = true; S.journal.entries.push({ t: Date.now(), day: jShown, kind: 'story', text: t }); break; }
      case 'jDel': jDirty = true; S.journal.entries.splice(+b.dataset.i, 1); break;
      case 'jExport': return jExport(!!b.dataset.all);
      default: return;
    }
    render();
  });
  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'notes') { C().notes = t.value; save(); }
    else if (t.id === 'jDay') { jShown = +t.value; render(); }
    else if (t.id === 'resetSure') $('resetGo').disabled = !t.checked;
    else if (t.id === 'dtLife') C().lifestyle = t.value;
    else if (t.id === 'jQ') { jF.q = t.value; render(); }
    else if (t.id === 'supFood' || t.id === 'supWater' || t.id === 'supHeads') { (S.supplies = S.supplies || {})[{ supFood: 'food', supWater: 'water', supHeads: 'heads' }[t.id]] = t.value === '' ? '' : Math.max(0, parseInt(t.value, 10) || 0); render(); }
    else if (t.id === 'jCampaign') { S.journal.name = t.value.trim(); render(); }
    else if (t.id === 'jTitle') { (S.journal.days[jShown] = S.journal.days[jShown] || {}).title = t.value.trim(); render(); }
    else if (t.id === 'gp') { (C().currency = C().currency || {}).gp = Math.max(0, +t.value || 0); render(); }
    else if (t.dataset && t.dataset.pctl) { const it = (C().inventory || []).find(x => x.id == t.dataset.id), x = it && packControls(C(), it)[+t.dataset.pctl]; if (x) { try { x.set(t.value); } catch (e) { E.content.note(x.pack.id, 'code', x.label, `its code failed at "${x.label}": ${e.message}`); } render(); } }
    else if (t.dataset && t.dataset.ichoice) { const it = (C().inventory || []).find(x => x.id == t.dataset.ichoice); if (it) { it.choice = t.value; render(); } }
    else if (t.dataset && t.dataset.act === 'foeNotes') { const e = S.enemies.find(x => x.id == t.dataset.id); if (e) { e.notes = t.value; save(); } }
    else if (t.dataset && t.dataset.pool) { const x = C().trackers.find(y => y.id == t.dataset.pool); if (x) { x.used = +x.max - Math.max(0, Math.min(+x.max, parseInt(t.value, 10) || 0)); render(); } }
    else if (t.id === 'atkTarget') { A.targetId = t.value; if (A.cond) heroCond(); renderAttack(); }
    else if (t.id === 'mindsSel') { S.minds = t.value; save(); }
    else if (t.dataset && t.dataset.act === 'foeScript') { const e = S.enemies.find(x => x.id == t.dataset.id); e.script = t.value; delete e.ask; if (t.value === 'fearless' && S.combat) MI().stay(e.id); render(); }
    else if (t.dataset && t.dataset.act === 'foeIntent') { MI().set(t.dataset.id, t.value); render(); }
    else if (t.dataset && t.dataset.abase) { const it = (C().inventory || []).find(i => i.id == t.dataset.abase); if (it) { it.armorBase = t.value; render(); } }
    else if (t.id === 'rollAbil' && R) rollWith(t.value);
    else if ((t.id === 'rollToolProf' || t.id === 'rollToolSkill') && R) rollWith(null, { [t.id === 'rollToolProf' ? 'prof' : 'skill']: t.checked });
    else if (t.id === 'atkTwo') { A.w.twoHands = t.checked; renderAttack(); }
    else if (t.id === 'atkW5') { A.w5 = t.checked; heroCond(); renderAttack(); }
    else if (t.id === 'foeW5' || t.id === 'foeSight' || t.id === 'foeCover') { FA[{ foeW5: 'w5', foeSight: 'sight', foeCover: 'cover' }[t.id]] = t.id === 'foeW5' ? t.checked : t.value; foeMode(); renderFoe(); }
    else if (t.id === 'atkNear' || t.id === 'atkSight') { A[t.id === 'atkNear' ? 'near' : 'sight'] = t.id === 'atkNear' ? t.checked : t.value; heroCond(); renderAttack(); }
    else if (t.id === 'atkCover' || t.id === 'atkLong') { A[t.id === 'atkCover' ? 'cover' : 'longRange'] = t.id === 'atkCover' ? t.value : t.checked; heroCond(); renderAttack(); }
    else if (t.id === 'rollExtra' && A) A.extra = t.value;   // stored, not re-rendered: a re-render here would eat the tap on Roll
    else if ((t.id === 'rollDc' || t.id === 'rollExtra') && R) { R[t.id === 'rollDc' ? 'dc' : 'extra'] = t.value; if (!auto()) renderRoll(); }
    else if (t.id === 'foeTo' && FA) { FA.to = [+t.value]; foeMode(); renderFoe(); }
    else if (t.dataset && t.dataset.act === 'initIn' && S.combat) { const x = byKey(t.dataset.k); if (!x) return; x.init = t.value === '' ? null : parseInt(t.value, 10) || 0;
      if (S.combat.fresh || !byKey(S.combat.cur)) { const f = fighters().find(y => y.init != null && (y.hero || +y.o.hp > 0)); if (f) { S.combat.cur = f.k; if (f.hero) S.active = parseInt(f.k.slice(1), 10); } }   // no one has acted: the highest goes first
      render(); }
    else if (t.dataset && t.dataset.act === 'moveIn' && S.combat) { const x = byKey(t.dataset.k); if (!x) return; const tn = turnOf(x), sp = T.NO_MOVE.some(k => (x.conditions || {})[k]) ? 0 : speedOf(x) * (1 + (+tn.dash || 0)), n = Math.max(0, parseInt(t.value, 10) || 0);
      if (n > sp) toast(`<b>${esc(x.name || 'Hero')}</b> has ${sp} ft of movement this turn${sp ? '. Dash (an action) adds its Speed again' : ''}.`); tn.moved = Math.min(n, sp); render(); }
    else if (t.dataset && t.dataset.act === 'foeInitIn') { const e = S.enemies.find(x => x.id == t.dataset.id); if (e) { e.init = parseInt(t.value, 10) || 0; S.enemies.sort((x, y) => (+y.init || 0) - (+x.init || 0)); render(); } }
    else if (t.id === 'castSlot') { A.free = t.value === 'free'; A.ritual = t.value === 'ritual'; A.slot = +t.value || 0; renderAttack(); }
    else if (t.id === 'castChoice') { A.choice = t.value; renderAttack(); }
    else if (t.id === 'mmType') { A.transmute = t.value; renderAttack(); }
    else if (t.id === 'atkMastery') { A.mastery = t.value; }
    else if (t.id === 'castOver') { A.over = t.checked; renderAttack(); }
    else if (t.id === 'dmgSwap') { A.dtype = t.value; renderAttack(); }
    else if (t.id === 'castAs') { const c = C(), n = +t.dataset.n || 1, bonus = !!t.dataset.bonus, res = t.dataset.res && tracked(c, t.dataset.res); A.ec.x.econ = Object.assign({}, A.ec.was);   // the action back, then n attacks of the Attack action instead (bonus: in place of Flurry strikes, a Bonus Action)
      if (t.checked && res && left(res) < (+t.dataset.k || 1)) { toast(`Not enough ${esc(t.dataset.res)}.`); t.checked = false; payTurn(c, 'action', `cast ${A.sp.name}`); }
      else if (t.checked && bonus) { if (payTurn(c, 'bonus', `cast ${A.sp.name}`)) { if (res) res.used = (+res.used || 0) + (+t.dataset.k || 1); } else { t.checked = false; payTurn(c, 'action', `cast ${A.sp.name}`); } }
      else if (t.checked) { let ok = true; for (let i = 0; i < n && ok; i++) ok = payTurn(c, 'attack', `cast ${A.sp.name} as an attack`); if (!ok) { A.ec.x.econ = Object.assign({}, A.ec.was); payTurn(c, 'action', `cast ${A.sp.name}`); t.checked = false; } }
      else payTurn(c, 'action', `cast ${A.sp.name}`);
      A.asAtk = t.checked; renderAttack(); }
    else if (t.id === 'castHigh') { A.high = t.checked ? t.dataset.res : ''; renderAttack(); }
    else if (t.id === 'castAlly') { A.ally = +t.value; renderAttack(); }
    else if (t.id === 'importFile' && t.files[0]) importSave(t.files[0]);
  });
  document.addEventListener('input', ev => {
    if (ev.target.id === 'cpQ' && CP) { const e = P(C()).list.find(x => x.name === CP.name); if (e) { castPickAsk(e, CP.cp, CP.label, ev.target.value); const i = $('cpQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    if (ev.target.id === 'crQ2' && pickFor) { pickFor.q = ev.target.value; openCreatures(pickFor.kind, pickFor.s); const i = $('crQ2'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  });
  $('dlg').addEventListener('close', () => {
    if (A && A.ec && !(A.paid || A.shot || A.outcome || A.dmgDone)) A.ec.x.econ = A.ec.was;   // closed before anything was rolled: nothing spent
    if (FA && FA.ec && !FA.paid) FA.ec.x.econ = FA.ec.was;
    if (R && R.ec && !R.res) R.ec.x.econ = R.ec.was;   // an action's check, closed before the roll
    A = null; FA = null; R = null; Q = null; $('dlgBody').innerHTML = ''; render(); });

  window.TrackerApp = { state: () => S, render, toast, log, pass, restParty, give, surprise: v => { if (!S.combat) surprise = v; }, budgetParty, skillCheck, trapSpring, hazard, HAZARDS, hero: () => C() };   // log(html): the Play page's rolls and the journal
  render();
})();
