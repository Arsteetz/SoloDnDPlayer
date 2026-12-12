// Mobile character tracker: one hero, their attacks and situational riders, and enemy cards.
// Saves to localStorage. Rules helpers live in tracker/logic.js (window.Tracker).
(function () {
  const T = window.Tracker;
  const KEY = 'mobileTracker.v1';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const uid = () => Date.now() + Math.floor(Math.random() * 1e6);
  const MONSTERS = (window.SRDEngine && window.SRDEngine.MONSTERS) || {};
  const ABN = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };

  const blankChar = () => ({
    version: 3, name: '', className: '', subClass: '', race: '', bg: '', level: '1', ac: '10', speed: '30ft', hitDice: 'd8',
    hp: '10', maxHp: '10', tempHp: '0', stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saves: {}, skills: {}, expertise: {}, trackers: [], weapons: [], spells: [], inventory: [], notes: '',
    deathSaves: { successes: 0, failures: 0 }, conditions: {},
    spellSlots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { max: 0, used: 0 }])),
  });

  let S = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.char) { s.roster = [{ char: s.char, riders: s.riders || [] }]; s.active = 0; delete s.char; delete s.riders; }   // saves from before the party
      if (s && s.roster && s.roster.length) return s;
    } catch (e) { /* fall through to a fresh state */ }
    return { mode: 'auto', tab: 'sheet', roster: [{ char: blankChar(), riders: [] }], active: 0, enemies: [], log: [], round: 1 };
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: storage is full.'); } };
  const HERO = () => S.roster[S.active] || S.roster[0];   // the hero (or sidekick) on screen
  const C = () => HERO().char;
  const auto = () => S.mode === 'auto';

  // ---------- log + toast ----------
  function log(text) { S.log.unshift({ t: Date.now(), text }); S.log = S.log.slice(0, 200); }
  let toastTimer;
  function toast(html) {
    const el = $('toast'); el.innerHTML = html; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
  }
  // A d20 test: auto rolls it, manual says what to roll.
  function d20Test(label, bonus) {
    if (auto()) {
      const r = T.rollD20(bonus);
      const msg = `<b>${esc(label)}</b>: ${r.total} <span class="muted">(d20 ${r.nat} ${T.sign(bonus)})</span>`;
      log(msg); toast(msg);
    } else toast(`<b>${esc(label)}</b>: roll <b>d20 ${T.sign(bonus)}</b>`);
    render();
  }

  // ---------- render ----------
  function render() {
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
    document.querySelectorAll('nav.bottom button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === S.tab ? 'page' : 'false'));
    ['sheet', 'fight', 'log'].forEach(t => { $('tab-' + t).hidden = S.tab !== t; });
    if (S.tab === 'sheet') renderSheet();
    if (S.tab === 'fight') renderFight();
    if (S.tab === 'log') $('tab-log').innerHTML = `<div class="row"><h2>Log</h2><button class="ghost" data-act="clearLog">Clear</button></div>` +
      (S.log.length ? `<ul class="log">${S.log.map(l => `<li>${l.text}</li>`).join('')}</ul>` : '<p class="muted">Rolls and damage show up here.</p>');
    save();
  }

  function hpCard(c) {
    const hp = +c.hp || 0, max = +c.maxHp || 1, pct = Math.max(0, Math.min(100, hp / max * 100));
    const ds = c.deathSaves || { successes: 0, failures: 0 };
    const bubbles = (kind, n) => [0, 1, 2].map(i => `<button class="pip ${i < n ? 'on' : ''} ${kind}" data-act="ds" data-kind="${kind}" data-i="${i}" aria-label="Death save ${kind} ${i + 1}" aria-pressed="${i < n}"></button>`).join('');
    return `<section class="card">
      <div class="row"><h2>Hit points</h2><span class="big">${hp}<span class="muted">/${max}</span>${+c.tempHp ? ` <span class="temp">+${+c.tempHp} temp</span>` : ''}</span></div>
      <div class="bar"><span style="width:${pct}%"></span></div>
      <div class="row gap"><input type="number" id="hpAmt" inputmode="numeric" min="0" placeholder="Amount" aria-label="HP amount">
        <button data-act="hp" data-dir="dmg" class="danger">Damage</button><button data-act="hp" data-dir="heal">Heal</button><button data-act="hp" data-dir="temp" class="ghost">Temp</button></div>
      ${hp === 0 ? `<div class="row gap death"><span>Death saves</span><span>✓ ${bubbles('successes', ds.successes)}</span><span>✗ ${bubbles('failures', ds.failures)}</span><button data-act="deathRoll">${auto() ? 'Roll' : 'Roll d20'}</button></div>` : ''}
    </section>`;
  }

  function renderSheet() {
    const c = C(), pb = T.prof(c);
    const sub = [c.race, c.className && `${c.className}${c.subClass ? ` (${c.subClass})` : ''}`, `Level ${T.level(c)}`].filter(Boolean).join(' · ');
    const features = (c.trackers || []).filter(t => !(+t.max > 0));
    const resources = (c.trackers || []).filter(t => +t.max > 0);
    const slots = Object.entries(c.spellSlots || {}).filter(([, s]) => +s.max > 0);
    $('tab-sheet').innerHTML = `
      <section class="card hero"><div class="row"><div><h1>${esc(c.name || 'New hero')}</h1><p class="muted">${esc(sub)}</p></div><div class="row gap" style="margin:0"><button class="ghost small" data-act="levelUp">Level up</button><button class="ghost small" data-act="edit">Edit</button></div></div>
        <div class="vitals">
          <div><b>${esc(c.ac)}</b><span>AC</span></div>
          <button data-act="init"><b>${T.sign(T.abilMod(c, 'dex'))}</b><span>Init</span></button>
          <div><b>${esc(c.speed)}</b><span>Speed</span></div>
          <div><b>+${pb}</b><span>Prof</span></div>
        </div></section>
      ${hpCard(c)}
      <section class="card"><h2>Abilities <span class="muted small">tap: check · Save</span></h2><div class="abils">
        ${T.ABILS.map(a => `<div class="abil"><button data-act="check" data-a="${a}"><span>${ABN[a]}</span><b>${T.sign(T.abilMod(c, a))}</b><small>${esc(c.stats[a])}</small></button>
          <button class="save ${c.saves[a] ? 'prof' : ''}" data-act="save" data-a="${a}">Save ${T.sign(T.saveBonus(c, a))}</button></div>`).join('')}
      </div></section>
      <section class="card"><details><summary><h2>Skills</h2></summary><div class="skills">
        ${Object.keys(T.SKILLS).map(s => `<button data-act="skill" data-s="${s}" class="${c.expertise[s] ? 'exp' : c.skills[s] ? 'prof' : ''}"><span>${T.SKILL_NAMES[s]}</span><b>${T.sign(T.skillBonus(c, s))}</b></button>`).join('')}
      </div></details></section>
      <section class="card"><h2>Conditions</h2><div class="chips">
        ${T.CONDITIONS.map(k => `<button class="chip ${c.conditions && c.conditions[k] ? 'on' : ''}" data-act="cond" data-k="${k}" aria-pressed="${!!(c.conditions && c.conditions[k])}">${k}</button>`).join('')}
      </div></section>
      ${resources.length ? `<section class="card"><h2>Uses</h2>${resources.map(t => `<div class="res"><div><b>${esc(t.name)}</b><small class="muted">${esc({ long: 'Long Rest', short: 'Short Rest', shortOne: '1 back on Short Rest' }[t.recharge] || '')}</small></div>
        <div class="pips">${Array.from({ length: +t.max }, (_, i) => `<button class="pip ${i < (+t.max - (+t.used || 0)) ? 'on' : ''}" data-act="use" data-id="${t.id}" data-i="${i}" aria-label="${esc(t.name)} use ${i + 1}"></button>`).join('')}</div></div>`).join('')}</section>` : ''}
      ${slots.length ? `<section class="card"><h2>Spell slots</h2>${slots.map(([lv, s]) => `<div class="res"><b>Level ${lv}</b><div class="pips">${Array.from({ length: +s.max }, (_, i) => `<button class="pip ${i < (+s.max - (+s.used || 0)) ? 'on' : ''}" data-act="slot" data-lv="${lv}" data-i="${i}" aria-label="Level ${lv} slot ${i + 1}"></button>`).join('')}</div></div>`).join('')}</section>` : ''}
      ${(c.spells || []).length || ((c.build || c.sidekick) && c.spellAbility) ? `<section class="card"><div class="row"><h2>Spells</h2>${(c.build || c.sidekick) && c.spellAbility ? '<button class="ghost small" data-act="pickSpells">Choose spells</button>' : ''}</div>
        ${c.spellAbility ? `<p class="small">Save DC <b>${8 + pb + T.abilMod(c, c.spellAbility)}</b> · Spell attack <b>${T.sign(pb + T.abilMod(c, c.spellAbility))}</b></p>` : ''}
        ${(c.spells || []).map(sp => { const d = window.SRDEngine.findSpell && window.SRDEngine.findSpell(sp.name); return `<details class="spell"><summary><b>${esc(sp.name)}</b> <span class="muted small">${sp.level == 0 || sp.level === 'C' ? 'Cantrip' : 'Level ' + esc(sp.level)}</span></summary>
          ${d ? `<p class="small muted">${esc(d.castTimeText || '')} · ${esc(d.range || '')} · ${esc(d.duration || '')}${d.concentration ? ' · Concentration' : ''}</p><p class="small">${esc(d.text || '')}</p>` : ''}
          ${sp.damage ? `<button class="small" data-act="spellDmg" data-id="${sp.id}">${auto() ? 'Roll' : 'Dice:'} ${esc(sp.damage)}</button>` : ''}</details>`; }).join('')}</section>` : ''}
      <section class="card"><details><summary><h2>Inventory</h2> <span class="muted small">${+((c.currency || {}).gp) || 0} GP</span></summary>
        ${(c.inventory || []).map(it => `<div class="res"><span>${esc(it.name)}${+it.qty > 1 ? ` × ${esc(it.qty)}` : ''}</span><button class="small ghost" data-act="itemDel" data-id="${it.id}" aria-label="Remove ${esc(it.name)}">✕</button></div>`).join('')}
        <div class="row gap"><input id="itemName" placeholder="Item" aria-label="Item name"><input id="itemQty" type="number" min="1" value="1" class="narrow" aria-label="Quantity"><button data-act="itemAdd">Add</button></div>
        <label>Gold (GP)<input id="gp" type="number" min="0" value="${+((c.currency || {}).gp) || 0}"></label></details></section>
      <section class="card"><div class="row"><h2>Situational features</h2><button class="ghost small" data-act="addRider">Add</button></div>
        <p class="muted small">Things like Charger or Sneak Attack. They show up as options when you hit, and turn-limited ones reset when you tap End Turn.</p>
        ${HERO().riders.map(r => `<div class="res"><div><b>${esc(r.name)}</b> <small class="muted">${esc(r.appliesTo)} · ${esc({ turn: 'once a turn', short: 'once per Short Rest', long: 'once per Long Rest', none: 'no limit' }[r.limit])}${r.used ? ' · used' : ''}</small></div>
          <div class="row gap">${r.used ? `<button class="small ghost" data-act="riderReset" data-id="${r.id}">Reset</button>` : ''}<button class="small ghost" data-act="riderDel" data-id="${r.id}" aria-label="Remove ${esc(r.name)}">✕</button></div></div>`).join('') || '<p class="muted small">None yet.</p>'}
      </section>
      ${features.length ? `<section class="card"><details><summary><h2>Features</h2></summary>${features.map(t => `<p><b>${esc(t.name)}</b> <span class="muted">${esc(t.desc || '')}</span></p>`).join('')}</details></section>` : ''}
      <section class="card"><h2>Notes</h2><textarea id="notes" rows="4" aria-label="Notes">${esc(c.notes)}</textarea></section>
      <section class="card row gap wrap"><button data-act="rest" data-kind="short">Short rest</button><button data-act="rest" data-kind="long">Long rest</button></section>
      <section class="card"><h2>Party</h2><div class="chips">${S.roster.map((h, i) => `<button class="chip ${i === S.active ? 'on' : ''}" data-act="hero" data-i="${i}" aria-pressed="${i === S.active}">${esc(h.char.name || 'New hero')}${h.char.sidekick ? ' (sidekick)' : ''}</button>`).join('')}</div>
        <div class="row gap wrap"><button class="primary" data-act="newChar">New hero</button><button data-act="sidekick">Add sidekick</button>
        <button class="ghost" data-act="export">Export</button><label class="button ghost">Import<input type="file" id="importFile" accept=".json" hidden></label>
        <button class="ghost" data-act="packs">Content packs (${window.Packs.count()})</button>
        <button class="ghost danger" data-act="removeHero">Remove ${esc(c.name || 'this hero')}</button></div></section>`;
  }

  function enemyCard(e) {
    const m = e.key && MONSTERS[e.key];
    const pct = Math.max(0, Math.min(100, e.hp / (e.maxHp || 1) * 100));
    const list = (title, arr, rollable) => arr && arr.length ? `<h4>${title}</h4>${arr.map((a, i) => `<p><b>${esc(a.name)}.</b> ${esc(a.text)}${rollable && auto() && (a.toHit != null || a.damage) ? ` <button class="small ghost" data-act="foeRoll" data-id="${e.id}" data-i="${i}">Roll</button>` : ''}</p>`).join('')}` : '';
    return `<article class="card enemy ${e.hp <= 0 ? 'down' : ''}">
      <div class="row"><div><h3>${esc(e.name)}</h3><small class="muted">${m ? `${esc(m.size)} ${esc(m.type)} · CR ${esc(m.cr)}` : 'Custom'}</small></div>
        <div class="row gap"><span class="pill">AC ${esc(e.ac)}</span><button class="small ghost" data-act="foeDel" data-id="${e.id}" aria-label="Remove ${esc(e.name)}">✕</button></div></div>
      <div class="row"><span class="big">${e.hp}<span class="muted">/${e.maxHp}</span></span>${e.hp <= 0 ? '<span class="pill danger">Down</span>' : ''}</div>
      <div class="bar foe"><span style="width:${pct}%"></span></div>
      <div class="row gap"><input type="number" inputmode="numeric" min="0" placeholder="Amount" id="amt-${e.id}" aria-label="${esc(e.name)} HP amount">
        <button class="danger" data-act="foeHp" data-dir="dmg" data-id="${e.id}">Damage</button><button data-act="foeHp" data-dir="heal" data-id="${e.id}">Heal</button></div>
      ${m ? `<details><summary>Stat block</summary>
        <p class="muted small">Speed ${esc(Object.entries(m.speed || {}).map(([k, v]) => k === 'walk' ? `${v} ft` : `${k} ${v} ft`).join(', '))} · ${esc(m.senses || '')}</p>
        <div class="abils mini">${T.ABILS.map(a => `<div><span>${ABN[a]}</span><b>${T.sign(T.mod(m.abilities[a]))}</b></div>`).join('')}</div>
        ${[['Vulnerable', m.vuln], ['Resist', m.resist], ['Immune', [].concat(m.immune || [], m.conditionImmune || [])]].filter(x => x[1] && x[1].length).map(([l, v]) => `<p class="small"><b>${l}</b> ${esc([].concat(v).join(', '))}</p>`).join('')}
        ${list('Traits', m.traits)}${list('Actions', m.actions, true)}${list('Bonus actions', m.bonusActions)}${list('Reactions', m.reactions)}${list('Legendary actions', m.legendaryActions)}
      </details>` : ''}
      <textarea rows="2" placeholder="Notes, extra features…" data-act="foeNotes" data-id="${e.id}" aria-label="${esc(e.name)} notes">${esc(e.notes)}</textarea>
    </article>`;
  }

  function renderFight() {
    const c = C();
    $('tab-fight').innerHTML = `
      <section class="card row"><h2>Round ${S.round}</h2><button class="primary" data-act="endTurn">End turn</button></section>
      <section class="card"><div class="row"><h2>Attacks</h2><button class="ghost small" data-act="edit">Edit</button></div>
        ${(c.weapons || []).map(w => `<button class="attack" data-act="attack" data-id="${w.id}"><b>${esc(w.name)}</b><span>${T.sign(T.attackBonus(c, w))} to hit · ${esc(T.damageParts(c, w, [])[0].dice)} ${esc(w.dmgType || '')}</span></button>`).join('') || '<p class="muted">No weapons yet. Tap Edit to add one.</p>'}
      </section>
      <section class="card"><h2>Enemies</h2>
        <div class="row gap"><input id="foeName" list="monsterList" placeholder="SRD monster or any name" aria-label="Enemy name"><input id="foeCount" type="number" min="1" max="12" value="1" aria-label="How many" class="narrow"><button data-act="foeAdd">Add</button></div>
        <datalist id="monsterList">${Object.values(MONSTERS).map(m => `<option value="${esc(m.name)}">`).join('')}</datalist>
        <p class="muted small">Custom enemy? Type a name, then set HP and AC: <input id="foeHP" type="number" placeholder="HP" class="narrow" aria-label="Custom HP"> <input id="foeAC" type="number" placeholder="AC" class="narrow" aria-label="Custom AC"></p>
      </section>
      ${S.enemies.map(enemyCard).join('')}
      ${S.enemies.some(e => e.hp <= 0) ? '<button class="ghost wide" data-act="clearDown">Clear defeated</button>' : ''}`;
  }

  // ---------- attack flow (dialog) ----------
  let A = null; // { w, targetId, adv, outcome, picks }
  function openAttack(w) {
    A = { w, targetId: (S.enemies.find(e => e.hp > 0) || {}).id || '', adv: 'normal', outcome: null, picks: [], dmgDone: false };
    renderAttack(); $('dlg').showModal();
  }
  function renderAttack() {
    const c = C(), w = A.w, bonus = T.attackBonus(c, w), target = S.enemies.find(e => e.id == A.targetId);
    const live = S.enemies.filter(e => e.hp > 0);
    let h = `<h2>${esc(w.name)}</h2>
      <label>Target <select id="atkTarget">${live.map(e => `<option value="${e.id}" ${e.id == A.targetId ? 'selected' : ''}>${esc(e.name)} (AC ${esc(e.ac)}, ${e.hp} HP)</option>`).join('')}<option value="" ${!target ? 'selected' : ''}>No target</option></select></label>`;
    if (!A.outcome) {
      h += `<div class="seg" role="group" aria-label="Advantage">${['dis', 'normal', 'adv'].map(v => `<button data-act="adv" data-v="${v}" aria-pressed="${A.adv === v}">${{ dis: 'Disadvantage', normal: 'Normal', adv: 'Advantage' }[v]}</button>`).join('')}</div>`;
      h += auto() ? `<button class="primary wide" data-act="atkRoll">Roll attack (d20 ${T.sign(bonus)})</button>`
        : `<p class="instr">Roll <b>${A.adv === 'normal' ? 'd20' : '2d20, keep ' + (A.adv === 'adv' ? 'higher' : 'lower')} ${T.sign(bonus)}</b>${target ? ` vs AC ${esc(target.ac)}` : ''}</p>
           <div class="row gap"><button class="danger" data-act="atkSet" data-v="miss">Miss</button><button class="primary" data-act="atkSet" data-v="hit">Hit</button><button data-act="atkSet" data-v="crit">Crit (nat 20)</button></div>`;
    } else {
      h += `<p class="result">${A.rollText || ''} <b class="${A.outcome}">${{ hit: 'Hit!', crit: 'Critical hit!', miss: 'Miss', 'hit?': 'Hit?' }[A.outcome]}</b></p>`;
      if (A.outcome === 'hit?') h += `<div class="row gap"><button class="danger" data-act="atkSet" data-v="miss">It missed</button><button class="primary" data-act="atkSet" data-v="hit">It hit</button></div>`;
      else if (A.outcome !== 'miss' && !A.dmgDone) h += damageStep(c, w, target);
    }
    h += `<div class="row end"><button class="ghost" data-act="close">${A.dmgDone || A.outcome === 'miss' ? 'Done' : 'Cancel'}</button></div>`;
    $('dlgBody').innerHTML = h;
  }
  function damageStep(c, w, target) {
    const riders = T.ridersFor(HERO().riders, w);
    let h = riders.length ? `<h3>On this hit…</h3>` + riders.map(r => `<fieldset class="rider"><legend>${esc(r.name)}</legend><p class="small muted">${esc(r.ask)}</p><div class="chips">
      ${r.options.map((o, i) => `<button class="chip ${A.picks.some(p => p.id === r.id && p.i === i) ? 'on' : ''}" data-act="pick" data-id="${r.id}" data-i="${i}">${esc(o.label.replace(/HALFLVL|PB/g, t => t === 'PB' ? T.prof(c) : Math.ceil(T.level(c) / 2)))}</button>`).join('')}
      </div></fieldset>`).join('') : '';
    const picks = A.picks.map(p => { const r = HERO().riders.find(x => x.id === p.id); return { id: p.id, name: r.name, ...r.options[p.i] }; });
    const parts = T.damageParts(c, w, picks);
    const crit = A.outcome === 'crit';
    if (auto()) h += `<button class="primary wide" data-act="dmgRoll">Roll damage${target ? ` on ${esc(target.name)}` : ''}</button>`;
    else h += `<p class="instr">Roll <b>${parts.map(p => `${T.diceLabel(p.dice, crit)}`).join(' + ')}</b>${parts.length > 1 ? ` <span class="small muted">(${parts.map(p => esc(p.label)).join(' + ')})</span>` : ''}${crit ? ' <span class="small">(dice doubled for the crit)</span>' : ''}</p>
      <div class="row gap"><input type="number" id="dmgIn" inputmode="numeric" min="0" placeholder="Total damage" aria-label="Damage you rolled"><button class="primary" data-act="dmgEnter">Apply${target ? ` to ${esc(target.name)}` : ''}</button></div>`;
    return h;
  }
  function finishDamage(total, text) {
    const target = S.enemies.find(e => e.id == A.targetId);
    const picks = A.picks.map(p => { const r = HERO().riders.find(x => x.id === p.id); return { id: p.id, name: r.name, ...r.options[p.i] }; });
    T.spendRiders(HERO().riders, picks);
    const notes = picks.filter(p => p.note).map(p => `${p.name}: ${p.note}`);
    let msg = `<b>${esc(A.w.name)}</b> ${A.outcome === 'crit' ? 'crits' : 'hits'}${target ? ` ${esc(target.name)}` : ''} for <b>${total}</b> ${esc(A.w.dmgType || '')} ${text ? `<span class="muted">(${text})</span>` : ''}`;
    if (target) { T.applyDamage(target, total); msg += ` → ${target.hp}/${target.maxHp} HP${target.hp <= 0 ? ' <b>Down!</b>' : ''}`; }
    if (notes.length) msg += `<br>${notes.map(esc).join('<br>')}`;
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

  // ---------- rider dialog ----------
  function openRider() {
    $('dlgBody').innerHTML = `<h2>Add a situational feature</h2>
      <p class="muted small">Pick a ready-made one, or build your own: a question to ask on a hit, what it adds, and how often it works.</p>
      <div class="chips">${T.RIDER_PRESETS.map((p, i) => `<button class="chip" data-act="riderPreset" data-i="${i}">${esc(p.name)}</button>`).join('')}</div>
      <h3>Custom</h3>
      <label>Name<input id="rd-name" placeholder="e.g. Savage Strike"></label>
      <label>Ask on a hit<input id="rd-ask" placeholder="e.g. Did you move 10 ft first?"></label>
      <div class="grid2"><label>Works with<select id="rd-to"><option value="melee">Melee</option><option value="ranged">Ranged</option><option value="any">Any weapon</option></select></label>
      <label>How often<select id="rd-limit"><option value="turn">Once a turn</option><option value="short">Once per Short Rest</option><option value="long">Once per Long Rest</option><option value="none">No limit</option></select></label></div>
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
    S.tab = 'sheet'; toast(`<b>${esc(sheet.name || 'Your hero')}</b> is ready.`); render();
  }
  const addRider = r => { HERO().riders.push({ id: uid(), used: false, ...JSON.parse(JSON.stringify(r)) }); };

  // ---------- import / export ----------
  function importSave(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result);
        const ch = d.char || d; // our own export, or a save file from the old dashboard
        if (!ch || !ch.stats) throw new Error('no character');
        addHero(ch, []);
        if (d.riders) HERO().riders = d.riders;
        else {
          const names = (ch.trackers || []).map(t => String(t.name).toLowerCase());
          T.RIDER_PRESETS.forEach(p => { if (names.some(n => n.includes(p.name.toLowerCase())) && !HERO().riders.some(r => r.name === p.name)) addRider(p); });
        }
        toast(`Loaded <b>${esc(HERO().char.name || 'hero')}</b>.`); render();
      } catch (e) { toast('That file is not a character save.'); }
    };
    rd.readAsText(file);
  }
  function exportSave() {
    const blob = new Blob([JSON.stringify({ char: HERO().char, riders: HERO().riders }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(C().name || 'hero').replace(/\W+/g, '_')}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function rest(kind) {
    const c = C();
    (c.trackers || []).forEach(t => {
      if (kind === 'long' || t.recharge === 'short') t.used = 0;
      else if (t.recharge === 'shortOne') t.used = Math.max(0, (+t.used || 0) - 1);
    });
    if (c.pactMagic) Object.values(c.spellSlots || {}).forEach(s => { s.used = 0; });
    if (kind === 'long') {
      c.hp = c.maxHp; c.tempHp = 0; c.deathSaves = { successes: 0, failures: 0 };
      Object.values(c.spellSlots || {}).forEach(s => { s.used = 0; });
    }
    T.resetRiders(HERO().riders, kind);
    log(`<b>${kind === 'long' ? 'Long' : 'Short'} rest.</b>${kind === 'short' ? ' Spend Hit Dice by healing with the HP box.' : ''}`);
    toast(`${kind === 'long' ? 'Long' : 'Short'} rest done.`);
  }

  function rollFoe(e, i) {
    const a = MONSTERS[e.key].actions[i]; const parts = [];
    if (a.toHit != null) { const r = T.rollD20(a.toHit); parts.push(`to hit <b>${r.total}</b> <span class="muted">(d20 ${r.nat})</span>${r.nat === 20 ? ' crit!' : ''}`); }
    if (a.save) parts.push(`DC ${a.save.dc} ${ABN[a.save.abil] || ''} save`);
    (a.damage || []).forEach(dm => { const r = T.roll(dm.dice); parts.push(`<b>${r.total}</b> ${esc(dm.type)}`); });
    const msg = `<b>${esc(e.name)}</b> ${esc(a.name)}: ${parts.join(', ')}`;
    log(msg); toast(msg);
  }

  // ---------- events ----------
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-act],[data-mode],[data-tab]'); if (!b) return;
    if (b.dataset.mode) { S.mode = b.dataset.mode; toast(auto() ? 'Auto roll: the app rolls the dice.' : 'Tell me what to roll: you roll real dice and type in the result.'); return render(); }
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
        if (b.dataset.dir === 'dmg') { T.applyDamage(c, n); log(`You take <b>${n}</b> damage → ${c.hp}/${c.maxHp}`); }
        else if (b.dataset.dir === 'heal') { if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; T.applyHeal(c, n); log(`You heal <b>${n}</b> → ${c.hp}/${c.maxHp}`); }
        else c.tempHp = Math.max(+c.tempHp || 0, n);
        break;
      }
      case 'ds': { const k = b.dataset.kind, i = +b.dataset.i; c.deathSaves[k] = c.deathSaves[k] > i ? i : i + 1; break; }
      case 'deathRoll':
        if (!auto()) return toast('Roll a <b>d20</b>: 10+ is a success, 1 counts as two failures, 20 brings you back with 1 HP.');
        { const n = T.rollD20(0).nat; const ds = c.deathSaves;
          if (n === 20) { c.hp = 1; c.deathSaves = { successes: 0, failures: 0 }; } else if (n === 1) ds.failures = Math.min(3, ds.failures + 2); else if (n >= 10) ds.successes = Math.min(3, ds.successes + 1); else ds.failures = Math.min(3, ds.failures + 1);
          const m = `Death save: <b>${n}</b>${n === 20 ? ' — back up with 1 HP!' : ''}`; log(m); toast(m); }
        break;
      case 'init': return d20Test('Initiative', T.abilMod(c, 'dex'));
      case 'check': return d20Test(`${ABN[b.dataset.a]} check`, T.abilMod(c, b.dataset.a));
      case 'save': return d20Test(`${ABN[b.dataset.a]} save`, T.saveBonus(c, b.dataset.a));
      case 'skill': return d20Test(T.SKILL_NAMES[b.dataset.s], T.skillBonus(c, b.dataset.s));
      case 'cond': c.conditions = c.conditions || {}; c.conditions[b.dataset.k] = !c.conditions[b.dataset.k]; break;
      case 'use': { const t = c.trackers.find(x => x.id == id); const left = +t.max - (+t.used || 0); t.used = +b.dataset.i < left ? +t.max - +b.dataset.i : +t.max - +b.dataset.i - 1; break; }
      case 'slot': { const s = c.spellSlots[b.dataset.lv]; const left = s.max - s.used; s.used = +b.dataset.i < left ? s.max - +b.dataset.i : s.max - +b.dataset.i - 1; break; }
      case 'spellDmg': {
        const sp = c.spells.find(x => x.id == id); const dice = String(sp.damage).match(/[\dd+\-\s]+/i);
        if (!auto() || !dice) return toast(`<b>${esc(sp.name)}</b>: roll <b>${esc(sp.damage)}</b>`);
        const r = T.roll(dice[0]); const m = `<b>${esc(sp.name)}</b>: ${r.total} <span class="muted">(${r.text})</span>`; log(m); toast(m); break;
      }
      case 'rest': rest(b.dataset.kind); break;
      case 'export': return exportSave();
      case 'newChar': return window.Creator.open(addHero);
      case 'sidekick': return window.Creator.sidekick(T.level(c), addHero);
      case 'levelUp':
        if (c.build) return window.Creator.levelUp(c, sheet => { HERO().char = sheet; toast(`<b>${esc(sheet.name)}</b> is now level ${sheet.level}.`); render(); });
        if (c.sidekick && +c.level < 20) { window.Build.sidekickLevel(c, +c.level + 1); toast(`<b>${esc(c.name)}</b> is now level ${c.level}. Add its new class features under Edit.`); break; }
        toast('This sheet was typed in or imported, so change its level, HP and features under Edit.'); return openEdit();
      case 'pickSpells': return window.Creator.spells(c, sheet => { HERO().char = sheet; render(); });
      case 'packs': return window.Packs.open();
      case 'hero': S.active = +b.dataset.i; window.scrollTo(0, 0); break;
      case 'removeHero': if (!confirm(`Remove ${c.name || 'this hero'}? Export first if you want to keep a copy.`)) return;
        S.roster.splice(S.active, 1); if (!S.roster.length) S.roster.push({ char: blankChar(), riders: [] }); S.active = 0; break;
      case 'itemAdd': { const n = $('itemName').value.trim(); if (!n) return $('itemName').focus(); (c.inventory = c.inventory || []).push({ id: uid(), name: n, qty: Math.max(1, +$('itemQty').value || 1) }); break; }
      case 'itemDel': c.inventory = c.inventory.filter(it => it.id != id); break;
      case 'addRider': return openRider();
      case 'riderPreset': addRider(T.RIDER_PRESETS[+b.dataset.i]); $('dlg').close(); toast(`Added <b>${esc(T.RIDER_PRESETS[+b.dataset.i].name)}</b>.`); break;
      case 'riderSave': {
        const name = $('rd-name').value.trim(); if (!name) return $('rd-name').focus();
        const dice = $('rd-dice').value.trim(), note = $('rd-note').value.trim(), opts = [];
        if (dice) opts.push({ label: `+${dice} damage`, dice }); if (note) opts.push({ label: note, note });
        if (!opts.length) opts.push({ label: 'Use it', note: name });
        addRider({ name, ask: $('rd-ask').value.trim() || `Use ${name}?`, appliesTo: $('rd-to').value, limit: $('rd-limit').value, options: opts });
        $('dlg').close(); break;
      }
      case 'riderDel': HERO().riders = HERO().riders.filter(r => r.id != id); break;
      case 'riderReset': HERO().riders.find(r => r.id == id).used = false; break;
      case 'endTurn': T.resetRiders(HERO().riders, 'turn'); S.round++; log(`<b>End of turn.</b> Round ${S.round}.`); toast('Turn over: once-a-turn features are ready again.'); break;
      case 'attack': return openAttack(c.weapons.find(w => w.id == id));
      case 'adv': A.adv = b.dataset.v; return renderAttack();
      case 'atkRoll': {
        const bonus = T.attackBonus(c, A.w), r = T.rollD20(bonus, A.adv), t = S.enemies.find(e => e.id == A.targetId);
        A.outcome = T.attackOutcome(r.nat, r.total, t ? t.ac : null);
        A.rollText = `Attack <b>${r.total}</b> <span class="muted">(d20 ${r.rolls.join('/')} ${T.sign(bonus)})</span>`;
        log(`<b>${esc(A.w.name)}</b>${t ? ` vs ${esc(t.name)}` : ''}: ${A.rollText} ${A.outcome}`);
        return renderAttack();
      }
      case 'atkSet': A.outcome = b.dataset.v; if (A.outcome === 'miss') log(`<b>${esc(A.w.name)}</b> misses.`); return renderAttack();
      case 'pick': {
        const i = +b.dataset.i, had = A.picks.some(p => p.id == id && p.i === i);
        A.picks = A.picks.filter(p => p.id != id); if (!had) A.picks.push({ id: +id, i }); return renderAttack();
      }
      case 'dmgRoll': {
        const picks = A.picks.map(p => { const r = HERO().riders.find(x => x.id === p.id); return { name: r.name, ...r.options[p.i] }; });
        const rolls = T.damageParts(c, A.w, picks).map(p => ({ ...T.roll(p.dice, { crit: A.outcome === 'crit' }), label: p.label }));
        return finishDamage(rolls.reduce((s, r) => s + r.total, 0), rolls.map(r => `${esc(r.label)} ${r.text}`).join('; '));
      }
      case 'dmgEnter': { const n = parseInt($('dmgIn').value, 10); if (isNaN(n)) return $('dmgIn').focus(); return finishDamage(Math.max(0, n), 'rolled by you'); }
      case 'foeAdd': {
        const name = $('foeName').value.trim(); if (!name) return $('foeName').focus();
        const key = Object.keys(MONSTERS).find(k => MONSTERS[k].name.toLowerCase() === name.toLowerCase());
        const mon = key ? { ...MONSTERS[key], key } : null; const n = Math.max(1, Math.min(12, +$('foeCount').value || 1));
        for (let i = 0; i < n; i++) {
          const e = T.makeEnemy(mon, n > 1 ? `${mon ? mon.name : name} ${i + 1}` : (mon ? mon.name : name), uid() + i);
          if (!mon) { e.hp = e.maxHp = +$('foeHP').value || 10; e.ac = +$('foeAC').value || 10; }
          S.enemies.push(e);
        }
        break;
      }
      case 'foeDel': S.enemies = S.enemies.filter(e => e.id != id); break;
      case 'clearDown': S.enemies = S.enemies.filter(e => e.hp > 0); break;
      case 'foeHp': {
        const e = S.enemies.find(x => x.id == id), n = Math.max(0, parseInt($('amt-' + id).value, 10) || 0); if (!n) return;
        if (b.dataset.dir === 'dmg') T.applyDamage(e, n); else T.applyHeal(e, n);
        log(`<b>${esc(e.name)}</b> ${b.dataset.dir === 'dmg' ? 'takes' : 'heals'} ${n} → ${e.hp}/${e.maxHp}`); break;
      }
      case 'foeRoll': rollFoe(S.enemies.find(x => x.id == id), +b.dataset.i); break;
      case 'clearLog': S.log = []; break;
      default: return;
    }
    render();
  });
  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'notes') { C().notes = t.value; save(); }
    else if (t.id === 'gp') { (C().currency = C().currency || {}).gp = Math.max(0, +t.value || 0); render(); }
    else if (t.dataset && t.dataset.act === 'foeNotes') { const e = S.enemies.find(x => x.id == t.dataset.id); if (e) { e.notes = t.value; save(); } }
    else if (t.id === 'atkTarget') { A.targetId = t.value; renderAttack(); }
    else if (t.id === 'importFile' && t.files[0]) importSave(t.files[0]);
  });
  $('dlg').addEventListener('close', () => { A = null; $('dlgBody').innerHTML = ''; render(); });

  window.TrackerApp = { state: () => S, render, toast };
  render();
})();
