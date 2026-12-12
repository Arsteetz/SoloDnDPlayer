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
  const env = () => ({ enemies: S.enemies, roster: S.roster.map(x => x.char), round: S.round, monsters: MONSTERS, saveOf: (ch, a) => saveOf(ch, P(ch), a) });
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

  let S = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.char) { s.roster = [{ char: s.char, riders: s.riders || [] }]; s.active = 0; delete s.char; delete s.riders; }   // saves from before the party
      if (s && s.roster && s.roster.length) { if (s.tab === 'log') s.tab = 'fight'; return s; }
    } catch (e) { /* fall through to a fresh state */ }
    return { mode: 'auto', tab: 'fight', roster: [{ char: blankChar(), riders: [] }], active: 0, enemies: [], log: [], round: 1 };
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
  // A d20 test: auto rolls it, manual says what to roll. why: where Advantage comes from (a feature or an item), if anywhere.
  // kind and o go to the engine (Halfling Luck, Reliable Talent...): kind 'check'|'save'|'initiative', o { ability, skill, proficient }.
  function d20Test(label, bonus, why = [], kind, o = {}) {
    const adv = why.length ? ` <span class="muted">Advantage: ${esc(why.join(', '))}</span>` : '';
    if (auto()) {
      const r0 = T.rollD20(bonus, why.length ? 'adv' : 'normal'), c = C(), r = kind ? HS.onD20(c, P(c), env(), kind, r0, o) : Object.assign({ note: '' }, r0);
      const msg = `<b>${esc(label)}</b>: ${r.total} <span class="muted">(d20 ${r0.rolls.join('/')} ${T.sign(bonus)})</span>${adv}${noteHtml([r.note])}`;
      log(msg); toast(msg);
    } else toast(`<b>${esc(label)}</b>: roll <b>${why.length ? '2d20, keep higher,' : 'd20'} ${T.sign(bonus)}</b>${adv}`);
    render();
  }

  // ---------- what features and items change ----------
  // The engine's profile of a sheet: AC, saves, Advantage, resistances, attacks... with features that are switched on
  // (c.fxOn) and magic items that are equipped (and attuned) counted in.
  function P(c = C()) {
    if (c.build && !c.choices) Object.assign(c, window.Build.derive(c.build, c));   // heroes built before the engine applied effects
    return F.derive(c);
  }
  // Party auras (Aura of Protection, Aura of Courage): another party member who is up counts as close enough (the app has no map).
  function auraOf(c) {
    const out = { save: 0, from: '', condImmune: [] };
    S.roster.forEach(({ char: x }) => { if (x === c || !(+x.hp > 0)) return; const q = P(x);
      q.list.forEach(e => { const a = e.def.aura; if (!a) return;
        if (a.save) { const v = Math.max(1, F.scale(a.save, e.ctx || q.ctx) || 0); if (v > out.save) { out.save = v; out.from = `${x.name || 'Ally'}'s ${e.name}`; } }
        (a.condImmune || []).forEach(k => { if (!out.condImmune.includes(k)) out.condImmune.push(k); }); }); });
    return out;
  }
  const saveOf = (c, p, a) => p.saveBonus(a) + auraOf(c).save;
  const adv = (p, ...keys) => [...new Set(keys.flatMap(k => p.advFor(k)))];
  const skillBonus = (c, p, s) => T.skillBonus(c, s) + (p.jack && !c.skills[s] ? Math.floor(p.pb / 2) : 0)
    + p.of('passiveBuff').filter(x => x.target === 'skill_' + s).reduce((n, x) => n + Math.max(1, p.mods[x.mod] || 0), 0);
  // A sidekick's attacks keep its stat block's numbers; a hero's come from the engine (features, magic weapons).
  const wpOf = (c, p, w) => (c.sidekick ? null : F.weaponProfile(p, w));
  const toHit = (c, w, wp, p) => (wp ? wp.toHit + (+w.atkBonus || 0)
    : T.attackBonus(c, w) + (p ? p.of('toHit').filter(x => x.target === 'any' || x.target === T.weaponKind(w)).reduce((n, x) => n + p.val(x), 0) : 0));
  // A spell as the cast dialog needs it: the engine's entry, or one you typed in yourself (sp.custom).
  const spellDef = sp => (E.findSpell && E.findSpell(sp.name)) || (sp.custom ? { name: sp.name, level: +sp.level || 0, cantripScale: !+sp.level, castTimeText: 'Your own spell', text: sp.custom.text || '',
    attack: sp.custom.kind === 'attack' ? 'ranged' : undefined, save: T.ABILS.includes(sp.custom.kind) ? sp.custom.kind : undefined, saveHalf: !!sp.custom.half, concentration: !!sp.custom.conc,
    damage: sp.custom.dice ? [{ dice: sp.custom.dice, type: sp.custom.type || '' }] : [] } : null);
  // Concentration ends: a new Concentration spell, a failed save, 0 HP, a rest, or you drop it.
  function endConcentration(c, why) { if (!c.concentrating) return; log(`Concentration on <b>${esc(c.concentrating)}</b> ends${why ? ` (${why})` : ''}.`); c.concentrating = ''; }
  // Damage while concentrating: a CON save (the engine's DC, Advantage from War Caster and the like), rolled in Auto mode.
  function concentrationSave(c, damage) {
    if (!c.concentrating) return;
    if (+c.hp === 0) return endConcentration(c, '0 HP');
    const p = P(c), dc = E.rules.concentrationDC(damage), bonus = saveOf(c, p, 'con'), why = adv(p, 'save_vs_concentration', 'save_con');
    if (!auto()) return toast(`<b>Concentration (${esc(c.concentrating)})</b>: roll a CON save, <b>${why.length ? '2d20, keep higher,' : 'd20'} ${T.sign(bonus)}</b> against DC ${dc}. If it fails, tap ✕ next to the spell.`);
    const r0 = T.rollD20(bonus, why.length ? 'adv' : 'normal'), r = HS.onD20(c, p, env(), 'save', r0, { ability: 'con', dc, against: 'concentration' }), ok = r.total >= dc;
    const msg = `<b>Concentration save</b> (${esc(c.concentrating)}): ${r.total} <span class="muted">(d20 ${r0.rolls.join('/')} ${T.sign(bonus)}${why.length ? ', Advantage: ' + esc(why.join(', ')) : ''})</span> vs DC ${dc}: <b>${ok ? 'kept' : 'lost'}</b>${noteHtml([r.note])}`;
    log(msg); toast(msg); if (!ok) endConcentration(c);
  }
  const spellAbil = (c, p) => c.spellAbility || ['int', 'wis', 'cha'].sort((x, y) => p.mods[y] - p.mods[x])[0];
  const itemDef = it => F.itemDef(it);
  const tracked = (c, name) => (c.trackers || []).find(t => +t.max > 0 && (t.name === name || t.name.startsWith(name + ':') || t.name === 'Feat: ' + name));
  const isOn = (c, name) => (c.fxOn || []).includes(name);

  const left = t => +t.max - (+t.used || 0);
  // A rider option that costs a spell slot (Divine Smite): its level, also read from older saves' labels ("Level 2 slot").
  const slotOf = o => +o.slot || +((/^Level (\d) slot/.exec(o.label || '') || [])[1]) || 0;
  const freeSmite = c => { const t = tracked(c, "Paladin's Smite"); return t && left(t) > 0 ? t : null; };
  const slotOpen = (c, n) => (n === 1 && !!freeSmite(c)) || Object.entries(c.spellSlots || {}).some(([l, s]) => +l >= n && +s.max - (+s.used || 0) > 0);
  // A feature's options: its own, or (Metamagic) the ones you learned, each costing Sorcery Points.
  const optionsOf = (c, d) => (d.metamagic ? [].concat((c.choices || {}).Metamagic || []).map(n => ({ name: n, text: F.METAMAGIC[n] || '', cost: { res: 'Font of Magic', n: parseInt(F.METAMAGIC[n], 10) || 1 } })) : d.options || []);
  // The option buttons a row shows: an item's all; a feature's that are in reach at this level (the ones you learned, when it makes you pick), as long as they fit.
  function shownOptions(c, p, e) {
    const d = e.def, learned = d.pick ? [].concat((c.choices || {})[d.pick.key] || []) : null;
    const opts = optionsOf(c, d).map((o, i) => [o, i]).filter(([o]) => e.item || ((o.use || o.text) && (o.level || o.min || 1) <= p.level && (!learned || learned.includes(o.name))));
    return e.item || opts.length <= 12 ? opts : [];
  }
  const usable = u => !!u && !!(u.heal || u.tempHp || u.save || u.damage || u.cost || u.run || u.allyTempHp || u.teleport || u.slotToRes || u.resToSlot || u.alsoHeal);
  // The rows of "Features and items": every limited-use feature, every switch (Rage), every magic item with a use.
  function actionRows(c, p) {
    const rows = [], seen = new Set();
    (c.trackers || []).filter(t => +t.max > 0).forEach(t => {
      const e = p.list.find(x => !x.item && tracked(c, x.name) === t); if (e) seen.add(e);
      rows.push({ t, e });
    });
    p.list.forEach(e => {
      if (seen.has(e)) return; const d = e.def;
      if (e.item ? (e.itemDef.charges || d.use || d.options) : (d.toggle || usable(d.use) || shownOptions(c, p, e).some(([o]) => o.use || typeof o.cost === 'object'))) rows.push({ e });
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
    if (d.toggle) btns += `<button class="small ${isOn(c, name) ? 'primary' : ''}" data-act="toggle" data-n="${esc(name)}" aria-pressed="${isOn(c, name)}">${isOn(c, name) ? 'On' : 'Turn on'}</button>`;
    // a feature's own options (the ones you learned, when it makes you pick): a button each, as long as they fit
    const opts = e ? shownOptions(c, p, e) : [];
    // a pool that heals (Lay on Hands, Healing Light): type how much to spend
    if (t && d.pool && d.heals && !d.use) btns += `<input type="number" class="narrow" min="1" id="pool-${t.id}" placeholder="${d.poolDie ? 'Dice' : 'HP'}" aria-label="${esc(name)}: how ${d.poolDie ? 'many dice' : 'much'} to spend"><button class="small" data-act="poolHeal" data-id="${t.id}" data-n="${esc(name)}">Heal${d.poolDie ? ` (${d.poolDie} each)` : ''}</button>`;
    if (opts.length) btns += opts.map(([o, i]) => `<button class="small" data-act="feat" ${key} data-o="${i}" title="${esc(o.text)}">${esc(o.name)}${o.cost > 1 ? ` (${o.cost})` : ''}</button>`).join('');
    else if (d.use && !d.toggle) btns += `<button class="small" data-act="feat" ${key}>${d.use.heal ? `Heal ${esc(F.dice(d.use.heal, ctx))}` : d.use.damage ? `Use: ${esc(F.dice(d.use.damage.dice, ctx))}` : 'Use'}${d.use.cost && d.use.cost.res !== name ? ` (${d.use.cost.n} ${esc(d.use.cost.res)})` : ''}</button>`;
    else if (d.roll && !d.toggle) btns += `<button class="small" data-act="feat" ${key}>${auto() ? 'Roll' : 'Dice:'} ${esc(F.dice(d.roll, ctx))}</button>`;
    else if (t && e && !it && !d.toggle && !(d.pool && d.heals) && +t.max <= 10) btns += `<button class="small" data-act="feat" ${key}>Use</button>`;   // spends a use (or its "or spend…" cost) and logs it
    const sub = t ? ({ long: 'Long Rest', short: 'Short Rest', shortOne: '1 back on Short Rest' }[t.recharge] || '') : it ? 'Magic item' : d.toggle ? 'Switch' : '';
    return `<div class="res wrap"><div><b>${esc(t ? t.name : name)}</b><small class="muted">${esc(sub)}</small></div><div class="row gap wrap" style="margin:0">${btns}<div class="pips">${pips}</div></div></div>`;
  }
  // Press a feature's or item's button: pay what it costs, then heal, give Temporary HP, or say what it does.
  function useFeature(name, itemId, oi) {
    const c = C(), p = P(c), e = p.list.find(x => (itemId ? x.item && x.item.id == itemId : !x.item && x.name === name)); if (!e) return;
    const d = e.def, it = e.item, opt = oi != null ? optionsOf(c, d)[oi] || null : null, use = opt ? opt.use || {} : d.use || {}, ctx = e.ctx || p.ctx;
    const label = opt ? `${e.name}: ${opt.name}` : e.name;
    if (use.arm) return toast(`<b>${esc(label)}</b> is offered when you hit: pick it in the attack dialog.`);
    if (use.cunning) return toast(`<b>Cunning Strike</b> is offered with Sneak Attack when you hit.`);
    const x = { u: e, opt, use, label, env: {} }, pre = HS.preUse(c, p, env(), x);   // once a turn, a pack's own checks
    if (pre.error) return toast(`<b>${esc(label)}</b>: ${esc(pre.error)}.`);
    if (pre.done) { const m = `<b>${esc(label)}</b>${noteHtml(pre.notes)}`; log(m); toast(m); return render(); }
    // the cost: an item's charges (or the item itself), the feature's own uses, or another resource (Focus Points)
    const spec = (opt && typeof opt.cost === 'object' && opt.cost) || use.cost || null;   // { res, n }: another resource pays (Focus Points, Sorcery Points)
    const cost = spec ? spec.n : opt ? (opt.free ? 0 : +opt.cost || 1) : 1;
    const pool = it ? (e.itemDef.charges ? { get left() { return e.itemDef.charges - (+it.used || 0); }, spend: n => { it.used = (+it.used || 0) + n; } } : null)
      : (t => t && { get left() { return +t.max - (+t.used || 0); }, spend: n => { t.used = (+t.used || 0) + n; } })(tracked(c, spec ? spec.res : e.name));
    let paidWith = '';
    if (pool && cost) {
      if (pool.left < cost) { paidWith = altCost(c, d, use); if (!paidWith) return toast(`<b>${esc(label)}</b>: nothing left to spend. It comes back on a rest.`); }
      else pool.spend(cost);
    }
    if (it && (e.itemDef.use || {}).consumable) { it.qty = (+it.qty || 1) - 1; if (it.qty <= 0) c.inventory = c.inventory.filter(x => x !== it); }
    // a feature that forces a save or deals damage (Breath Weapon, Howl), or heals someone else: the cast dialog, with its DC and type
    if (!it && (use.save || use.damage || (use.heal && use.ally))) {
      const dc = use.save ? (typeof use.save.dc === 'number' ? use.save.dc : 8 + p.pb + (use.save.dc === 'spell' ? (p.mods[spellAbil(c, p)] || 0) + p.spellDC : Math.max(...String(use.save.dc).split('|').map(a => p.mods[a] || 0)))) : 0;
      const type = use.damage ? (use.damage.type === 'ancestry' ? p.ancestry() || 'Fire' : use.damage.type || '') : '';
      const def = { name: label, level: 0, text: (opt && opt.text) || d.text || '', area: !!use.area, save: use.save && use.save.abil, saveHalf: !!(use.save && use.save.half), condition: (use.conditions || []).join(', '),
        damage: use.damage ? [{ dice: String(F.dice(use.damage.dice, ctx)), type }] : [], heal: use.heal ? { dice: String(F.dice(use.heal, ctx)) } : undefined };
      log(`<b>${esc(label)}</b>${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}${dc ? `: ${ABN[use.save.abil]} save DC ${dc}` : ''}.`);
      A = { sp: { name: label, feature: true }, def, lvl: 0, slots: [], slot: 0, paid: true, dc, ally: S.active, hit: 1, targetId: (S.enemies.find(e => e.hp > 0) || {}).id || '', adv: 'normal', why: [], outcome: null, picks: [], dmgDone: false };
      renderAttack(); $('dlg').showModal(); return render();
    }
    const amount = (expr, what, apply) => {
      const dice = String(typeof expr === 'number' ? expr : F.dice(expr, ctx));
      if (!auto() && /d/.test(dice)) return `roll <b>${esc(dice)}</b> and add it with the ${what} button`;
      const r = T.roll(dice); apply(r.total); return `<b>${r.total}</b> ${what === 'Heal' ? 'HP' : 'Temporary HP'} <span class="muted">(${esc(r.text)})</span>`;
    };
    const parts = [];
    if (use.heal) parts.push(amount(use.heal, 'Heal', n => { if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; T.applyHeal(c, n); }));
    if (use.tempHp) parts.push(amount(use.tempHp, 'Temp', n => { c.tempHp = Math.max(+c.tempHp || 0, n); }));
    if (use.cast) parts.push(`cast <b>${esc(use.cast)}</b>${use.dc ? ` (save DC ${use.dc})` : ''}`);
    if (use.damage) { const dice = String(F.dice(use.damage.dice, ctx)), ty = esc(use.damage.type || ''); parts.push(auto() ? (r => `<b>${r.total}</b> ${ty} damage <span class="muted">(${esc(r.text)})</span>`)(T.roll(dice)) : `roll <b>${esc(dice)}</b> ${ty} damage`); }
    if (use.save) { const dc = typeof use.save.dc === 'number' ? use.save.dc : 8 + p.pb + (use.save.dc === 'spell' ? (p.mods[spellAbil(c, p)] || 0) + p.spellDC : Math.max(...String(use.save.dc).split('|').map(a => p.mods[a] || 0)));
      parts.push(`${ABN[use.save.abil] || ''} save DC <b>${dc}</b>${use.save.half ? ' (half damage on a success)' : ''}${use.conditions ? `, or ${esc(use.conditions.join(', '))}` : ''}`); }
    if (!use.heal && !use.tempHp && !use.damage && (!opt || d.pick) && d.roll) { const dice = F.dice(d.roll, ctx); parts.push(auto() ? (r => `<b>${r.total}</b> <span class="muted">(${esc(r.text)})</span>`)(T.roll(dice)) : `roll <b>${esc(dice)}</b>`); }
    const more = HS.postUse(c, p, env(), x);   // Arcane Ward, Portent, slots for uses, Temp HP for allies, teleport...
    const text = (opt && opt.text) || use.text || use.note || (!parts.length && !more.length && d.text) || '';
    const msg = `<b>${esc(label)}</b>${paidWith ? ` <span class="muted">(paid with ${esc(paidWith)})</span>` : ''}${parts.length ? ': ' + parts.join(', ') : ''}${text ? `<br><span class="small">${esc(text)}</span>` : ''}${noteHtml(more)}`;
    log(msg); toast(msg); render();
  }
  // "Once per Long Rest, or spend a Rage use / a level 3+ slot / a Pact Magic slot to do it again": pays that instead. Returns what paid, or ''.
  function altCost(c, d, use) {
    const or = use.orCost || d.orCost, txt = String(d.text || '');
    if (or) { const t = tracked(c, or.res); if (t && left(t) >= (or.n || 1)) { t.used = (+t.used || 0) + (or.n || 1); return `${or.n || 1} ${or.res}`; } }
    const m = /or (?:spend|expend) a (?:level (\d)\+? (?:spell )?slot|(Pact(?: Magic)?) slot)/i.exec(txt) || /or spend a (level \d+) slot/i.exec(txt);
    if (m) { const min = +m[1] || +String(m[1] || '').replace(/\D/g, '') || 1, lv = Object.keys(c.spellSlots || {}).map(Number).sort((a, b) => a - b).find(l => l >= min && +c.spellSlots[l].max - (+c.spellSlots[l].used || 0) > 0);
      if (lv) { c.spellSlots[lv].used = (+c.spellSlots[lv].used || 0) + 1; return `a level ${lv} spell slot`; } }
    const r = /or spend an? ([A-Z][\w' ]+?) (?:use|die)\b/.exec(txt); if (r) { const t = tracked(c, r[1].trim()); if (t && left(t) > 0) { t.used = (+t.used || 0) + 1; return `1 ${t.name}`; } }
    return '';
  }
  function toggleFeature(name) {
    const c = C(), e = P(c).list.find(x => x.name === name); c.fxOn = c.fxOn || [];
    if (isOn(c, name)) { c.fxOn = c.fxOn.filter(n => n !== name); log(`<b>${esc(name)}</b> ends.`); return render(); }
    const cost = e && e.def.use && e.def.use.cost, t = tracked(c, cost ? cost.res : name), n = cost ? cost.n : 1;
    if (t) { if (+t.max - (+t.used || 0) < n) return toast(`<b>${esc(name)}</b>: no uses left.`); t.used = (+t.used || 0) + n; }
    c.fxOn.push(name);
    const msg = `<b>${esc(name)}</b> is on. Its effects are counted in until you switch it off${e && e.def.toggle.endsOn === 'nextTurn' ? ' or end your turn' : ''}.`; log(msg); toast(msg); render();
  }

  // ---------- render ----------
  function render() {
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
    document.querySelectorAll('nav.bottom button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === S.tab ? 'page' : 'false'));
    ['sheet', 'fight'].forEach(t => { $('tab-' + t).hidden = S.tab !== t; });
    if (S.tab === 'sheet') renderSheet(); else renderFight();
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
      <div class="row gap small" style="margin:0"><select id="hpType" aria-label="Damage type"><option value="">Damage type</option>${DTYPES.map(t => `<option value="${t}">${t}</option>`).join('')}</select><label class="small"><input type="checkbox" id="hpAtk" checked> from an attack</label></div>
      ${hp === 0 ? `<div class="row gap death"><span>Death saves</span><span>✓ ${bubbles('successes', ds.successes)}</span><span>✗ ${bubbles('failures', ds.failures)}</span><button data-act="deathRoll">${auto() ? 'Roll' : 'Roll d20'}</button></div>` : ''}
    </section>`;
  }

  // ---------- Character page: who you are and what you carry ----------
  function itemRow(c, it) {
    const d = itemDef(it), magic = (d && !(d.use || {}).consumable) || /\+[1-3]\b/.test(it.name), off = it.equipped === false;
    return `<div class="res wrap"><div><b>${esc(it.name)}</b>${+it.qty > 1 ? ` × ${esc(it.qty)}` : ''}${d ? ` <small class="muted">${esc(d.rarity || '')}${d.attune ? ' · needs attunement' : ''}</small>` : ''}
        ${d && d.text ? `<details><summary class="small muted">What it does</summary><p class="small">${esc(d.text)}</p></details>` : ''}
        ${d && d.type === 'weapon' ? `<div class="row gap" style="margin:4px 0 0"><input id="base-${it.id}" list="weaponList" value="${esc((d.weapon || {}).base || '')}" placeholder="Which weapon? e.g. Longsword" aria-label="Base weapon for ${esc(it.name)}"><button class="small" data-act="itemAttack" data-id="${it.id}">Add attack</button></div>` : ''}</div>
      <div class="row gap" style="margin:0">${magic ? `<button class="small ${off ? 'ghost' : 'primary'}" data-act="equip" data-id="${it.id}" aria-pressed="${!off}">${off ? 'Stowed' : 'Equipped'}</button>` : ''}
        ${d && d.attune ? `<button class="small ${it.attuned ? 'primary' : 'ghost'}" data-act="attune" data-id="${it.id}" aria-pressed="${!!it.attuned}">${it.attuned ? 'Attuned' : 'Attune'}</button>` : ''}
        <button class="small ghost" data-act="itemDel" data-id="${it.id}" aria-label="Remove ${esc(it.name)}">✕</button></div></div>`;
  }
  function renderSheet() {
    const c = C(), p = P(c);
    const sub = [c.race, c.className && `${c.className}${c.subClass ? ` (${c.subClass})` : ''}`, `Level ${T.level(c)}`].filter(Boolean).join(' · ');
    const features = (c.trackers || []).filter(t => !(+t.max > 0));
    $('tab-sheet').innerHTML = `
      <section class="card hero"><div class="row"><div><h1>${esc(c.name || 'New hero')}</h1><p class="muted">${esc(sub)}</p></div><div class="row gap" style="margin:0"><button class="ghost small" data-act="levelUp">Level up</button><button class="ghost small" data-act="edit">Edit</button></div></div></section>
      <section class="card"><h2>Party</h2><div class="chips">${S.roster.map((h, i) => `<button class="chip ${i === S.active ? 'on' : ''}" data-act="hero" data-i="${i}" aria-pressed="${i === S.active}">${esc(h.char.name || 'New hero')}${h.char.sidekick ? ' (sidekick)' : ''}</button>`).join('')}</div>
        <div class="row gap wrap"><button class="primary" data-act="newChar">New hero</button><button data-act="sidekick">Add sidekick</button><button data-act="companion">Add companion</button>
        <button class="ghost" data-act="export">Export</button><label class="button ghost">Import<input type="file" id="importFile" accept=".json" hidden></label>
        <button class="ghost" data-act="packs">Content packs (${window.Packs.count()})</button>
        <button class="ghost danger" data-act="removeHero">Remove ${esc(c.name || 'this hero')}</button></div></section>
      <section class="card"><h2>Skills <span class="muted small">tap to roll</span></h2><div class="skills">
        ${Object.keys(T.SKILLS).map(s => `<button data-act="skill" data-s="${s}" class="${c.expertise[s] ? 'exp' : c.skills[s] ? 'prof' : ''}"><span>${T.SKILL_NAMES[s]}${adv(p, 'skill_' + s).length ? ' ▲' : ''}</span><b>${T.sign(skillBonus(c, p, s))}</b></button>`).join('')}
      </div></section>
      <section class="card"><div class="row"><h2>Inventory and magic items</h2><span class="muted small">${+((c.currency || {}).gp) || 0} GP</span></div>
        <p class="muted small">Equip a magic item (and attune to it if it asks) and what it does is applied for you: AC, saves, attacks. Items with a use or charges get a button on the Play page. Attuned: ${p.attuned}/${p.attuneMax}.</p>
        ${(c.inventory || []).map(it => itemRow(c, it)).join('')}
        <div class="row gap"><input id="itemName" list="itemList" placeholder="Item, or pick a magic item" aria-label="Item name"><input id="itemQty" type="number" min="1" value="1" class="narrow" aria-label="Quantity"><button data-act="itemAdd">Add</button></div>
        <datalist id="itemList">${Object.values(E.ITEMS || {}).map(d => `<option value="${esc(d.name)}">`).join('')}</datalist>
        <datalist id="weaponList">${Object.keys(F.WEAPONS).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <label>Gold (GP)<input id="gp" type="number" min="0" value="${+((c.currency || {}).gp) || 0}"></label></section>
      <section class="card"><div class="row"><h2>Situational features</h2><button class="ghost small" data-act="addRider">Add</button></div>
        <p class="muted small">Things like Charger or Sneak Attack. They show up as options when you hit, and turn-limited ones reset when you tap End Turn.</p>
        ${HERO().riders.map(r => `<div class="res"><div><b>${esc(r.name)}</b> <small class="muted">${esc(r.appliesTo)} · ${esc({ turn: 'once a turn', short: 'once per Short Rest', long: 'once per Long Rest', none: 'no limit' }[r.limit])}${r.pool ? ` · ${r.pool - (r.spent || 0)}/${r.pool} left` : ''}${r.used ? ' · used' : ''}</small></div>
          <div class="row gap">${r.used || r.spent ? `<button class="small ghost" data-act="riderReset" data-id="${r.id}">Reset</button>` : ''}<button class="small ghost" data-act="riderDel" data-id="${r.id}" aria-label="Remove ${esc(r.name)}">✕</button></div></div>`).join('') || '<p class="muted small">None yet.</p>'}
      </section>
      ${features.length ? `<section class="card"><details><summary><h2>Features</h2></summary>${features.map(t => `<p><b>${esc(t.name)}</b> <span class="muted">${esc(t.desc || '')}</span></p>`).join('')}</details></section>` : ''}`;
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

  // ---------- Play page: everything a fight needs, yours and theirs, then the story ----------
  function renderFight() {
    const c = C(), p = P(c), pb = p.pb;
    const slots = Object.entries(c.spellSlots || {}).filter(([, s]) => +s.max > 0);
    const caster = (c.spells || []).length || ((c.build || c.sidekick) && c.spellAbility);
    const au = auraOf(c), defenses = [['Resist', p.resist], ['Immune', [...new Set(p.immune.concat(p.condImmune, au.condImmune))]]].filter(x => x[1].length).map(([l, v]) => `<b>${l}</b> ${esc(v.join(', '))}`).join(' · ')
      + (au.save ? `${p.resist.length || p.immune.length ? ' · ' : ''}<b>Saves +${au.save}</b> ${esc(au.from)}` : '');
    const rows = actionRows(c, p), ab = spellAbil(c, p);
    const attackRow = w => { const wp = wpOf(c, p, w); return `<button class="attack" data-act="attack" data-id="${w.id}"><b>${esc(w.name)}</b><span>${T.sign(toHit(c, w, wp, p))} to hit · ${esc(T.damageParts(c, w, [], wp).map(x => x.dice).join(' + '))} ${esc((wp || w).dmgType || '')}</span></button>`; };
    $('tab-fight').innerHTML = `
      <section class="card hero"><div class="row"><div><h1>${esc(c.name || 'New hero')}</h1><p class="muted">Round ${S.round}${S.roster.length > 1 ? ` · <span class="chips inline">${S.roster.map((h, i) => `<button class="chip ${i === S.active ? 'on' : ''}" data-act="hero" data-i="${i}" aria-pressed="${i === S.active}">${esc(h.char.name || 'New hero')}</button>`).join('')}</span>` : ''}</p></div><button class="primary" data-act="endTurn">End turn</button></div>
        <div class="vitals">
          <div title="${esc(p.acWhy.join(', '))}"><b>${p.ac}</b><span>AC</span></div>
          <button data-act="init"><b>${T.sign(p.initBonus)}</b><span>Init</span></button>
          <div><b>${p.speed} ft</b><span>Speed</span></div>
          <div><b>+${pb}</b><span>Prof</span></div>
        </div>
        ${c.hook && (c.hook.ward || (c.hook.portent || []).length) ? `<p class="small">${c.hook.ward ? `<span class="pill">Arcane Ward ${c.hook.ward} HP</span> ` : ''}${(c.hook.portent || []).length ? `<span class="pill">Portent: ${c.hook.portent.join(', ')}</span>` : ''}</p>` : ''}
        ${c.form ? `<p class="small"><span class="pill">Wild Shape form of ${esc(c.form.of)}</span> <button class="small" data-act="leaveForm">Leave the form</button></p>` : tracked(c, 'Wild Shape') ? `<p class="small"><button class="small" data-act="wildShape">Wild Shape (${left(tracked(c, 'Wild Shape'))} left)</button></p>` : ''}
        ${c.concentrating ? `<p class="small"><span class="pill">Concentrating: ${esc(c.concentrating)}</span> <button class="small ghost" data-act="concEnd" aria-label="Stop concentrating on ${esc(c.concentrating)}">✕</button></p>` : ''}
        ${(t => t ? `<p class="small"><b>Senses</b> ${esc(t)}</p>` : '')([...new Set([c.senses].concat(p.senses || []).filter(Boolean).flatMap(x => String(x).split(/,\s*/)))].join(', '))}
        ${p.acWhy.length ? `<p class="small muted">AC includes ${esc(p.acWhy.join(', '))}</p>` : ''}${defenses ? `<p class="small">${defenses}</p>` : ''}</section>
      ${!c.name && !c.className ? '<section class="card"><p>No hero yet. Make one on the Character page.</p><button class="primary" data-tab="sheet">Go to Character</button></section>' : ''}
      ${hpCard(c)}
      <section class="card"><div class="row"><h2>Attacks</h2><span class="row gap" style="margin:0">${p.attacks > 1 ? `<span class="pill">${p.attacks} per Attack action</span>` : ''}${caster ? '' : '<button class="ghost small" data-act="addSpell">Add spell</button>'}<button class="ghost small" data-act="edit">Edit</button></span></div>
        ${(c.weapons || []).map(attackRow).join('') || '<p class="muted">No weapons yet. Tap Edit to add one.</p>'}
      </section>
      ${caster ? `<section class="card"><div class="row"><h2>Spells</h2><span class="row gap" style="margin:0"><button class="ghost small" data-act="addSpell">Add spell</button>${(c.build || c.sidekick) && c.spellAbility ? '<button class="ghost small" data-act="pickSpells">Choose spells</button>' : ''}</span></div>
        <p class="small">Save DC <b>${8 + pb + p.mods[ab] + p.spellDC}</b> · Spell attack <b>${T.sign(pb + p.mods[ab])}</b></p>
        ${slots.map(([lv, s]) => `<div class="res"><b>Level ${lv} slots</b><div class="pips">${Array.from({ length: +s.max }, (_, i) => `<button class="pip ${i < (+s.max - (+s.used || 0)) ? 'on' : ''}" data-act="slot" data-lv="${lv}" data-i="${i}" aria-label="Level ${lv} slot ${i + 1}"></button>`).join('')}</div></div>`).join('')}
        ${(c.spells || []).map(sp => { const d = spellDef(sp), lvl = d ? d.level : +sp.level || 0, sd = d ? T.spellDice(d, p.level, lvl) : { dice: sp.damage || '' };
          return `<button class="attack" data-act="cast" data-id="${sp.id}"><b>${esc(sp.name)}</b><span>${lvl ? 'Level ' + lvl : 'Cantrip'}${d && d.attack ? ` · ${T.sign(pb + p.mods[ab])} to hit` : d && d.save ? ` · ${ABN[d.save]} save` : ''}${sd.dice ? ` · ${esc(sd.dice)} ${esc(sd.type || '')}` : ''}${d && d.concentration ? ' · Concentration' : ''}</span></button>`; }).join('')}
      </section>` : ''}
      ${rows.length ? `<section class="card"><h2>Features and items</h2>${rows.map(r => actionRow(c, p, r)).join('')}</section>` : ''}
      <section class="card"><h2>Enemies</h2>
        <div class="row gap"><input id="foeName" list="monsterList" placeholder="SRD monster or any name" aria-label="Enemy name"><input id="foeCount" type="number" min="1" max="12" value="1" aria-label="How many" class="narrow"><button data-act="foeAdd">Add</button></div>
        <datalist id="monsterList">${Object.values(MONSTERS).map(m => `<option value="${esc(m.name)}">`).join('')}</datalist>
        <p class="muted small">Custom enemy? Type a name, then set HP and AC: <input id="foeHP" type="number" placeholder="HP" class="narrow" aria-label="Custom HP"> <input id="foeAC" type="number" placeholder="AC" class="narrow" aria-label="Custom AC"></p>
      </section>
      ${S.enemies.map(enemyCard).join('')}
      ${S.enemies.some(e => e.hp <= 0) ? '<button class="ghost wide" data-act="clearDown">Clear defeated</button>' : ''}
      <section class="card"><h2>Abilities <span class="muted small">tap: check · Save · ▲ Advantage</span></h2>
        <label class="small">Save against <select id="saveVs"><option value="">anything</option>${['charmed', 'frightened', 'poisoned', 'prone', 'spell', 'escape'].map(k => `<option value="${k}">${k}</option>`).join('')}</select></label><div class="abils">
        ${T.ABILS.map(a => `<div class="abil"><button data-act="check" data-a="${a}"><span>${ABN[a]}${adv(p, 'check_' + a).length ? ' ▲' : ''}</span><b>${T.sign(p.mods[a])}</b><small>${esc(p.scores[a])}</small></button>
          <button class="save ${p.saveProf.includes(a) ? 'prof' : ''}" data-act="save" data-a="${a}">Save ${T.sign(saveOf(c, p, a))}${adv(p, 'save_' + a).length ? ' ▲' : ''}</button></div>`).join('')}
      </div></section>
      <section class="card"><h2>Conditions</h2><div class="chips">
        ${T.CONDITIONS.map(k => `<button class="chip ${c.conditions && c.conditions[k] ? 'on' : ''}" data-act="cond" data-k="${k}" aria-pressed="${!!(c.conditions && c.conditions[k])}">${k}</button>`).join('')}
      </div></section>
      <section class="card row gap wrap"><button data-act="rest" data-kind="short">Short rest</button><button data-act="rest" data-kind="long">Long rest</button></section>
      <section class="card"><h2>Story</h2><textarea id="notes" rows="5" placeholder="Write what happens. The rolls are kept below." aria-label="Story notes">${esc(c.notes)}</textarea>
        <div class="row"><h3>Rolls</h3>${S.log.length ? '<button class="ghost small" data-act="clearLog">Clear</button>' : ''}</div>
        ${S.log.length ? `<ul class="log">${S.log.slice(0, 6).map(l => `<li>${l.text}</li>`).join('')}</ul>${S.log.length > 6 ? `<details><summary class="small muted">Older rolls (${S.log.length - 6})</summary><ul class="log">${S.log.slice(6).map(l => `<li>${l.text}</li>`).join('')}</ul></details>` : ''}` : '<p class="muted small">Rolls and damage show up here.</p>'}
      </section>`;
  }

  // ---------- attack and spell flow (dialog) ----------
  let A = null; // { w | sp, targetId, adv, outcome, picks, dmgDone, ... }
  const targetNow = () => S.enemies.find(e => e.id == A.targetId);
  const picksNow = () => (A.picks.map(x => { const r = HERO().riders.find(y => y.id === x.id); return { id: x.id, name: r.name, ...r.options[x.i] }; }));
  function openAttack(w) {
    const c = C(), p = P(c), wp = wpOf(c, p, w), targetId = (S.enemies.find(e => e.hp > 0) || {}).id || '';
    // the engine's own Advantage (Vex, Steady Aim, Reckless Attack, Grappler) on top of the profile's
    const m = wp ? HS.attackMods(c, p, env(), { wp, target: S.enemies.find(e => e.id == targetId) }) : { adv: [] };
    const why = wp ? [...new Set(adv(p, 'attack_' + wp.ability, 'attack_any').concat(m.adv))] : [];
    A = { w, targetId, adv: why.length ? 'adv' : 'normal', why, outcome: null, picks: [], dmgDone: false };
    renderAttack(); $('dlg').showModal();
  }
  function openCast(sp) {
    const c = C(), def = spellDef(sp), lvl = def ? def.level : +sp.level || 0;
    const slots = lvl ? Object.entries(c.spellSlots || {}).filter(([n, s]) => +n >= lvl && s.max - s.used > 0).map(([n]) => +n) : [];
    const why = adv(P(c), 'attack_spell');
    const fr = freeLeft(c, sp) > 0;   // a species or feat spell: once per Long Rest without a slot, offered first
    A = { sp, def, lvl, slots, slot: fr ? 0 : slots[0] || 0, free: fr, ally: S.active, hit: 1, targetId: (S.enemies.find(e => e.hp > 0) || {}).id || '', adv: why.length ? 'adv' : 'normal', why, outcome: null, picks: [], dmgDone: false };
    renderAttack(); $('dlg').showModal();
  }
  // A granted spell's free casts left: the feat's own uses (Magic Initiate), else once per Long Rest.
  const freeLeft = (c, sp) => !sp.free ? 0 : sp.free.res ? (t => (t ? left(t) : 0))(tracked(c, sp.free.res.replace(/^Feat: /, ''))) : 1 - (+sp.free.used || 0);
  // What the open dialog attacks with: its name, attack bonus, damage dice and (for a spell) how it resolves.
  function atkNow() {
    const c = C(), p = P(c), t = targetNow(), m = t && t.key && MONSTERS[t.key];
    if (A.sp) {
      const ab = spellAbil(c, p), d = A.def;
      const sd = d ? T.spellDice(d, p.level, (A.slot || A.lvl) + (A.high ? 1 : 0)) : { dice: (String(A.sp.damage || '').match(/[\dd+\-\s]+/i) || [''])[0].trim(), type: '', hits: 1 };
      if (d && d.heal && d.heal.addMod && p.mods[ab]) sd.dice += T.sign(p.mods[ab]);
      const kind = !sd.dice && !(d && (d.attack || d.save)) ? 'util' : !d ? 'auto' : d.heal ? 'heal' : d.attack ? 'attack' : d.save ? 'save' : 'auto';
      // what features add to a spell's damage (the engine's dmgBonus effects for cantrips or spells), then the extras you picked
      const lvl0 = !(d ? d.level : +A.sp.level), plus = kind === 'heal' || !sd.dice || A.sp.feature ? 0 : p.of('dmgBonus').filter(x => x.target === 'spell' || (x.target === 'cantrip' && lvl0)).reduce((n, x) => n + p.val(x), 0);
      const parts = sd.dice ? [{ label: A.sp.name, dice: sd.dice + (plus ? T.sign(plus) : '') }] : [];
      if (kind !== 'heal') picksNow().forEach(x => { if (x.dice) parts.push({ label: x.name, dice: T.resolveDice(x.dice, c) }); });
      return { name: A.sp.name, bonus: p.pb + p.mods[ab], dc: A.dc || 8 + p.pb + p.mods[ab] + p.spellDC, parts, type: sd.type, crit: 20, kind, hits: sd.hits, m };
    }
    const wp = wpOf(c, p, A.w);
    // extra damage against one kind of creature (Dragon Slayer) only counts against that kind
    const fits = wp && { ...wp, extraDamage: wp.extraDamage.filter(x => !x.vs || (m && x.vs.some(v => String(m.type).toLowerCase().includes(v)))) };
    const parts = T.cunning(T.damageParts(c, A.w, picksNow(), fits), picksNow());
    if (m && /fiend|undead/i.test(m.type) && picksNow().some(x => slotOf(x))) parts.push({ label: 'Divine Smite (Fiend or Undead)', dice: '1d8' });
    return { name: A.w.name, bonus: toHit(c, A.w, wp, p), parts, type: (wp || A.w).dmgType || '', crit: p.critRange, kind: 'attack', hits: 1, why: wp ? wp.why.concat(wp.dmgWhy) : [], m };
  }
  // A spell's slot is spent the moment you commit to casting it.
  function pay() {
    if (!A.sp || A.paid) return; A.paid = true;
    if (A.slot) C().spellSlots[A.slot].used++;
    else if (A.free) { const t = A.sp.free.res && tracked(C(), A.sp.free.res.replace(/^Feat: /, '')); if (t) t.used = (+t.used || 0) + 1; else A.sp.free.used = 1; }
    if (A.high) { const t = tracked(C(), 'Overcast'); if (t) t.used = (+t.used || 0) + 1; }
    if (A.def && A.def.concentration) { endConcentration(C(), `casting ${A.sp.name}`); C().concentrating = A.sp.name; }
    log(`Casts <b>${esc(A.sp.name)}</b>${A.slot ? ` with a level ${A.slot} slot` : A.free ? ' (free cast)' : ''}${A.high ? ' (Highcast: one level higher)' : ''}${A.def && A.def.concentration ? ' (Concentration)' : ''}.`);
  }
  function renderAttack() {
    const c = C(), n = atkNow(), target = targetNow(), d = A.def;
    const live = S.enemies.filter(e => e.hp > 0);
    let h = `<h2>${esc(n.name)}</h2>`;
    if (A.sp && d && !A.sp.feature) h += `<p class="small muted">${esc(d.castTimeText || '')} · ${esc(d.range || '')} · ${esc(d.duration || '')}${d.concentration ? ' · Concentration' : ''}</p>`;
    else if (A.sp && d && d.damage.length) h += `<p class="small muted">${esc(d.damage.map(x => `${x.dice} ${x.type}`).join(' + '))}</p>`;
    if (n.kind === 'heal') h += `<label>Who is healed <select id="castAlly">${S.roster.map((x, i) => `<option value="${i}" ${i == A.ally ? 'selected' : ''}>${esc(x.char.name || 'Hero')} (${esc(x.char.hp)}/${esc(x.char.maxHp)} HP)</option>`).join('')}</select></label>`;
    else if (n.kind !== 'util') h += `<label>Target <select id="atkTarget">${live.map(e => `<option value="${e.id}" ${e.id == A.targetId ? 'selected' : ''}>${esc(e.name)} (AC ${esc(e.ac)}, ${e.hp} HP)</option>`).join('')}<option value="" ${!target ? 'selected' : ''}>No target</option></select></label>`;
    if (A.sp && A.lvl && !A.paid) h += `<label>Spell slot <select id="castSlot">${A.slots.map(l => `<option value="${l}" ${l === A.slot ? 'selected' : ''}>Level ${l} (${c.spellSlots[l].max - c.spellSlots[l].used} left)</option>`).join('')}${freeLeft(c, A.sp) > 0 ? `<option value="free" ${A.free ? 'selected' : ''}>Free cast (once per Long Rest)</option>` : ''}<option value="0" ${!A.slot && !A.free ? 'selected' : ''}>${A.slots.length ? 'No slot (ritual, item, free casting)' : 'No slots left: cast without one'}</option></select></label>`;
    const oc = tracked(c, 'Overcast');   // Thaumaturge Highcast: the slot counts one level higher
    if (A.sp && A.slot && !A.paid && oc && left(oc) > 0 && (P(c).list.find(e => e.name === 'Overcast') || {}).def) h += `<label class="small"><input type="checkbox" id="castHigh" ${A.high ? 'checked' : ''}> Highcast: the slot counts as level ${A.slot + 1} (1 Overcast use)</label>`;
    if (n.hits > 1) h += `<p class="small">${A.hit} of ${n.hits}: each one is its own attack roll.</p>`;
    const noDmg = !n.parts.length, landed = ['hit', 'crit', 'fail'].includes(A.outcome) || (A.outcome === 'saved' && d && d.saveHalf && !noDmg);
    const done = A.dmgDone || (A.outcome && A.outcome !== 'hit?' && (!landed || noDmg));
    if (n.kind === 'util') { h += A.paid ? '<p class="result"><b class="hit">Cast.</b></p>' : '<button class="primary wide" data-act="castNow">Cast</button>'; }
    else if (n.kind === 'heal' || n.kind === 'auto') { if (!A.dmgDone) h += damageStep(c, n, target); }
    else if (!A.outcome && n.kind === 'save') {
      h += `<p class="instr">The target makes a <b>${ABN[d.save]} save against DC ${n.dc}</b>${d.saveHalf ? ' (half damage if it saves)' : ''}.</p>
        ${auto() && n.m ? '<button class="primary wide" data-act="saveRoll">Roll its save</button>' : ''}
        <div class="row gap"><button class="primary" data-act="atkSet" data-v="fail">It failed</button><button class="danger" data-act="atkSet" data-v="saved">It saved</button></div>`;
    } else if (!A.outcome) {
      h += `<div class="seg" role="group" aria-label="Advantage">${['dis', 'normal', 'adv'].map(v => `<button data-act="adv" data-v="${v}" aria-pressed="${A.adv === v}">${{ dis: 'Disadvantage', normal: 'Normal', adv: 'Advantage' }[v]}</button>`).join('')}</div>`;
      if (A.why.length) h += `<p class="small muted">Advantage from ${esc(A.why.join(', '))}</p>`;
      h += auto() ? `<button class="primary wide" data-act="atkRoll">Roll attack (d20 ${T.sign(n.bonus)})</button>`
        : `<p class="instr">Roll <b>${A.adv === 'normal' ? 'd20' : '2d20, keep ' + (A.adv === 'adv' ? 'higher' : 'lower')} ${T.sign(n.bonus)}</b>${target ? ` vs AC ${esc(target.ac)}` : ''}</p>
           <div class="row gap"><button class="danger" data-act="atkSet" data-v="miss">Miss</button><button class="primary" data-act="atkSet" data-v="hit">Hit</button><button data-act="atkSet" data-v="crit">Crit (nat ${n.crit < 20 ? n.crit + '-' : ''}20)</button></div>`;
      if (n.why && n.why.length) h += `<p class="small muted">Counted in: ${esc(n.why.join(', '))}</p>`;
    } else {
      h += `<p class="result">${A.rollText || ''} <b class="${A.outcome}">${{ hit: 'Hit!', crit: 'Critical hit!', miss: 'Miss', 'hit?': 'Hit?', fail: 'Failed the save', saved: 'Saved' }[A.outcome]}</b></p>`;
      if (A.outcome === 'hit?') h += `<div class="row gap"><button class="danger" data-act="atkSet" data-v="miss">It missed</button><button class="primary" data-act="atkSet" data-v="hit">It hit</button></div>`;
      else if (landed && noDmg) h += `<p class="small">${esc(d && d.condition ? `The target is ${d.condition}.` : 'It takes effect.')}</p>`;
      else if (!done) h += damageStep(c, n, target);
    }
    if (A.dmgDone && n.kind !== 'attack' && n.kind !== 'save') h += `<p class="result">${A.rollText || ''}</p>`;
    if (done && A.hit < n.hits) h += `<button class="primary wide" data-act="nextHit">Next one (${A.hit + 1} of ${n.hits})</button>`;
    if (A.sp && d) h += `${d.area && A.dmgDone ? '<p class="small muted">Area spell: give the same damage to the others it caught with their Damage box.</p>' : ''}<details><summary class="small muted">Spell text</summary><p class="small">${esc(d.text || '')}</p></details>`;
    h += `<div class="row end gap">${A.sp && !A.paid && (A.sp.custom || !C().build) ? '<button class="ghost danger small" data-act="spellDel">Remove spell</button>' : ''}<button class="ghost" data-act="close">${done || A.paid ? 'Done' : 'Cancel'}</button></div>`;
    $('dlgBody').innerHTML = h;
  }
  function damageStep(c, n, target) {
    const heal = n.kind === 'heal', crit = A.outcome === 'crit', half = A.outcome === 'saved';
    const riders = heal ? [] : T.ridersFor(HERO().riders, A.sp ? { spell: true } : A.w).filter(r => (!r.whenOn || isOn(c, r.whenOn)) && (!r.cost || !tracked(c, r.cost.res) || left(tracked(c, r.cost.res)) >= r.cost.n));
    let h = riders.length ? `<h3>On this hit…</h3>` + riders.map(r => `<fieldset class="rider"><legend>${esc(r.name)}</legend><p class="small muted">${esc(r.ask)}</p><div class="chips">
      ${r.options.map((o, i) => slotOf(o) && !slotOpen(c, slotOf(o)) ? '' : `<button class="chip ${A.picks.some(x => x.id === r.id && x.i === i) ? 'on' : ''}" data-act="pick" data-id="${r.id}" data-i="${i}">${esc(o.label.replace(/HALFLVL|PB/g, t => t === 'PB' ? T.prof(c) : Math.ceil(T.level(c) / 2)))}</button>`).join('')}
      </div></fieldset>`).join('') : '';
    const who = heal ? (S.roster[A.ally] || HERO()).char.name || 'hero' : target && target.name;
    if (auto()) h += `<button class="primary wide" data-act="dmgRoll">Roll ${heal ? 'healing' : 'damage'}${who ? ` ${heal ? 'for' : 'on'} ${esc(who)}` : ''} (${n.parts.map(x => T.diceLabel(x.dice, crit)).join(' + ')})</button>`;
    else h += `<p class="instr">Roll <b>${n.parts.map(x => `${T.diceLabel(x.dice, crit)}`).join(' + ')}</b>${n.parts.length > 1 ? ` <span class="small muted">(${n.parts.map(x => esc(x.label)).join(' + ')})</span>` : ''}${crit ? ' <span class="small">(dice doubled for the crit)</span>' : ''}${half ? ' <span class="small">(type the full roll: it is halved for you)</span>' : ''}</p>
      <div class="row gap"><input type="number" id="dmgIn" inputmode="numeric" min="0" placeholder="Total ${heal ? 'healing' : 'damage'}" aria-label="${heal ? 'Healing' : 'Damage'} you rolled"><button class="primary" data-act="dmgEnter">Apply${who ? ` to ${esc(who)}` : ''}</button></div>`;
    return h;
  }
  // A weapon miss: Graze and the like (the engine's onMiss).
  function graze() {
    if (!A.w) return; const c = C(), p = P(c), wp = wpOf(c, p, A.w), t = targetNow(); if (!wp) return;
    const xs = HS.onMiss(c, p, env(), { target: t, wp }); if (!xs.length) return;
    const n = xs.reduce((s, x) => s + x.amount, 0); if (t) T.applyDamage(t, n);
    const msg = `<b>${esc(A.w.name)}</b> misses, but ${esc(xs.map(x => x.text).join(', '))}${t ? ` → ${esc(t.name)} ${t.hp}/${t.maxHp} HP` : ''}${noteHtml(xs.notes)}`;
    A.rollText = (A.rollText || '') + `<br>${msg}`; log(msg); toast(msg);
  }
  // base: the weapon's own roll ({ text: "2d6[1,5] +3" }), so Great Weapon Fighting and Savage Attacker can reroll it.
  function finishDamage(total, text, base) {
    pay();
    const n = atkNow(), target = targetNow(), picks = picksNow(), note = text ? ` <span class="muted">(${text})</span>` : '';
    let msg;
    if (n.kind === 'heal') {
      const ch = (S.roster[A.ally] || HERO()).char; if (+ch.hp === 0) ch.deathSaves = { successes: 0, failures: 0 };
      T.applyHeal(ch, total); msg = `<b>${esc(n.name)}</b> heals ${esc(ch.name || 'hero')} for <b>${total}</b>${note} → ${ch.hp}/${ch.maxHp} HP`;
    } else {
      if (A.outcome === 'saved') total = Math.floor(total / 2);
      T.spendRiders(HERO().riders, picks);
      picks.filter(x => slotOf(x)).forEach(x => {   // Divine Smite: the free cast first, else the slot (or the lowest higher one)
        const c = C(), free = slotOf(x) === 1 && freeSmite(c), lv = Object.keys(c.spellSlots || {}).map(Number).sort((a, b) => a - b).find(l => l >= slotOf(x) && +c.spellSlots[l].max - (+c.spellSlots[l].used || 0) > 0);
        if (free) { free.used = (+free.used || 0) + 1; log(`${esc(x.name)}: free cast (Paladin's Smite).`); } else if (lv) { c.spellSlots[lv].used = (+c.spellSlots[lv].used || 0) + 1; log(`${esc(x.name)}: a level ${lv} slot is spent.`); }
      });
      picks.forEach(x => { const r = HERO().riders.find(y => y.id === x.id), t = r && r.cost && tracked(C(), r.cost.res); if (t) t.used = (+t.used || 0) + r.cost.n; });
      const notes = picks.filter(x => x.note).map(x => `${x.name}: ${x.note}`);
      // what the engine adds on a weapon hit: Weapon Mastery, Savage Attacker, Great Weapon Fighting, Goliath boons, Piercer...
      const c = C(), wp = A.w && wpOf(c, P(c), A.w), extra = wp && ['hit', 'crit'].includes(A.outcome) ? HS.onHit(c, P(c), env(), { target, wp, crit: A.outcome === 'crit', adv: A.adv, natural: A.nat, base }) : [];
      const hostNotes = extra.notes || [];
      total += extra.reduce((s, x) => s + x.amount, 0);
      msg = `<b>${esc(n.name)}</b> ${A.outcome === 'crit' ? 'crits' : 'hits'}${target ? ` ${esc(target.name)}` : ''} for <b>${total}</b> ${esc(n.type)}${A.outcome === 'saved' ? ' (saved: half)' : ''}${note}${extra.length ? ` <span class="muted">(+ ${esc(extra.map(x => x.text).join(', '))})</span>` : ''}${noteHtml(hostNotes)}`;
      if (target) { T.applyDamage(target, total); msg += ` → ${target.hp}/${target.maxHp} HP${target.hp <= 0 ? ' <b>Down!</b>' : ''}`; }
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
  let pickFor = null;   // { kind: 'companion' | 'wild', q }
  function openCreatures(kind) {
    const c = C(); pickFor = pickFor && pickFor.kind === kind ? pickFor : { kind, q: '' };
    const max = kind === 'wild' ? window.Build.wildShapeCR(T.level(c), /Moon/.test(c.subClass || '')) : 99, q = pickFor.q.toLowerCase();
    const xs = Object.entries(MONSTERS).filter(([, m]) => (kind !== 'wild' || (/beast/i.test(m.type) && window.Build.crNum(m.cr) <= max && (T.level(c) >= 8 || !(m.speed || {}).fly)))
      && (!q || m.name.toLowerCase().includes(q) || String(m.type).toLowerCase().includes(q))).sort((a, b) => window.Build.crNum(b[1].cr) - window.Build.crNum(a[1].cr) || a[1].name.localeCompare(b[1].name)).slice(0, 60);
    $('dlgBody').innerHTML = `<h2>${kind === 'wild' ? 'Wild Shape' : 'Add a companion'}</h2>
      <p class="muted small">${kind === 'wild' ? `A Beast of CR ${max < 1 ? '1/' + 1 / max : max} or lower${T.level(c) < 8 ? ' without a fly Speed' : ''}. You keep your HP, INT, WIS, CHA and proficiencies, and gain ${T.level(c)} Temporary HP. It spends a Wild Shape use.` : 'Any creature, at its stat block: a familiar, a Primal Companion, a steed, a summon. It joins the party with its own sheet.'}</p>
      <input id="crQ2" placeholder="Search creatures" value="${esc(pickFor.q)}" aria-label="Search creatures">
      ${xs.map(([k, m]) => `<button class="pickcard" data-act="creaturePick" data-k="${esc(k)}"><b>${esc(m.name)}</b><span>CR ${esc(m.cr)} · ${esc(m.size)} ${esc(m.type)} · AC ${m.ac} · ${m.hp} HP</span></button>`).join('') || '<p class="muted">No creature fits.</p>'}
      <div class="row end"><button class="ghost" data-act="close">Cancel</button></div>`;
    if (!$('dlg').open) $('dlg').showModal();
  }
  function pickCreature(key) {
    const c = C();
    if (pickFor.kind === 'wild') {
      const t = tracked(c, 'Wild Shape'); if (t && left(t) < 1) return toast('No Wild Shape uses left.');
      if (t) t.used = (+t.used || 0) + 1;
      const f = window.Build.wildShape(key, c); f.trackers = f.trackers.filter(x => !(+x.max > 0)).concat(JSON.parse(JSON.stringify((c.trackers || []).filter(x => +x.max > 0))));
      S.roster.push({ char: f, riders: JSON.parse(JSON.stringify(HERO().riders)), formOf: S.active }); S.active = S.roster.length - 1;
      log(`<b>${esc(c.name)}</b> takes the shape of a <b>${esc(MONSTERS[key].name)}</b> (${T.level(c)} Temporary HP).`);
    } else { const f = window.Build.sidekick(key, { any: true, cls: 'Companion', level: 1 }); S.roster.push({ char: f, riders: [] }); S.active = S.roster.length - 1; log(`<b>${esc(f.name)}</b> joins the party.`); }
    $('dlg').close(); S.tab = 'fight'; render();
  }
  // Leaving a Wild Shape form: HP, Temporary HP, uses spent and conditions go back to the druid.
  function leaveForm() {
    const h = HERO(), d = S.roster[h.formOf]; if (!d) { S.roster.splice(S.active, 1); S.active = 0; return; }
    const f = h.char, D = d.char; D.hp = f.hp; D.tempHp = f.tempHp; D.conditions = f.conditions; D.deathSaves = f.deathSaves;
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
      (c.spells || []).forEach(x => { if (x.free) x.free.used = 0; });
      Object.values(c.spellSlots || {}).forEach(s => { s.used = 0; if (s.extra) { s.max -= s.extra; s.extra = 0; } });   // slots made with Font of Magic vanish
    }
    c.fxOn = []; endConcentration(c, 'rest');
    (c.inventory || []).forEach(it => { const rc = (itemDef(it) || {}).recharge; if (rc === 'short' || (kind === 'long' && rc !== 'never')) it.used = 0; });   // shortcut: all charges come back at dawn, roll "1d6+1" style recharges yourself with the pips
    T.resetRiders(HERO().riders, kind);
    const notes = HS.onRest(c, P(c), env(), kind);
    log(`<b>${kind === 'long' ? 'Long' : 'Short'} rest.</b>${kind === 'short' ? ' Spend Hit Dice by healing with the HP box.' : ''}${noteHtml(notes)}`);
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
        if (b.dataset.dir === 'dmg') {   // reactions (Uncanny Dodge, Deflect Attacks) only for an attack; Relentless Rage and the like at 0 HP
          const d = HS.takeDamage(c, P(c), env(), [{ amount: n, type: ($('hpType') || {}).value || '' }], { attack: !!($('hpAtk') || {}).checked });
          const msg = `You take <b>${d.total}</b>${d.total !== n ? ` (of ${n})` : ''} damage → ${c.hp}/${c.maxHp}${noteHtml(d.notes)}`; log(msg); if (d.notes.length) toast(msg); if (d.total) concentrationSave(c, d.total);
        }
        else if (b.dataset.dir === 'heal') { if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; T.applyHeal(c, n); log(`You heal <b>${n}</b> → ${c.hp}/${c.maxHp}`); }
        else c.tempHp = Math.max(+c.tempHp || 0, n);
        break;
      }
      case 'ds': { const k = b.dataset.kind, i = +b.dataset.i; c.deathSaves[k] = c.deathSaves[k] > i ? i : i + 1; break; }
      case 'deathRoll':
        if (!auto()) return toast('Roll a <b>d20</b>: 10+ is a success, 1 counts as two failures, 20 brings you back with 1 HP.');
        { const p = P(c), why = adv(p, 'death'), r0 = T.rollD20(0, why.length ? 'adv' : 'normal'), r = HS.onD20(c, p, env(), 'death', r0, { dc: 10 }), n = r.nat, ds = c.deathSaves;
          if (n === 20) { c.hp = 1; c.deathSaves = { successes: 0, failures: 0 }; } else if (n === 1) ds.failures = Math.min(3, ds.failures + 2); else if (n >= 10) ds.successes = Math.min(3, ds.successes + 1); else ds.failures = Math.min(3, ds.failures + 1);
          const m = `Death save: <b>${n}</b>${why.length ? ` <span class="muted">(Advantage: ${esc(why.join(', '))})</span>` : ''}${n === 20 ? ' — back up with 1 HP!' : ''}${noteHtml([r.note])}`; log(m); toast(m); }
        break;
      case 'init': { const p = P(c), notes = HS.onInitiative(c, p, env()); if (notes.length) log(`<b>Initiative</b>${noteHtml(notes)}`); return d20Test('Initiative', p.initBonus, adv(p, 'initiative'), 'initiative'); }
      case 'check': { const p = P(c); return d20Test(`${ABN[b.dataset.a]} check`, p.mods[b.dataset.a], adv(p, 'check_' + b.dataset.a), 'check', { ability: b.dataset.a }); }
      case 'save': { const p = P(c), a = b.dataset.a, vs = ($('saveVs') || {}).value || ''; return d20Test(`${ABN[a]} save${vs ? ` vs ${vs}` : ''}`, saveOf(c, p, a), adv(p, 'save_' + a, ...(vs ? ['save_vs_' + vs] : [])), 'save', { ability: a, against: vs }); }
      case 'skill': { const p = P(c), k = b.dataset.s; return d20Test(T.SKILL_NAMES[k], skillBonus(c, p, k), adv(p, 'skill_' + k, 'check_' + T.SKILLS[k]), 'check', { ability: T.SKILLS[k], skill: k, proficient: !!c.skills[k] }); }
      case 'toggle': return toggleFeature(b.dataset.n);
      case 'feat': return useFeature(b.dataset.n, id, b.dataset.o);
      case 'charge': { const it = c.inventory.find(x => x.id == id), max = itemDef(it).charges, left = max - (+it.used || 0); it.used = +b.dataset.i < left ? max - +b.dataset.i : max - +b.dataset.i - 1; break; }
      case 'equip': { const it = c.inventory.find(x => x.id == id); it.equipped = it.equipped === false; if (!it.equipped) it.attuned = false; break; }
      case 'attune': {
        const it = c.inventory.find(x => x.id == id), p = P(c);
        if (!it.attuned && p.attuned >= p.attuneMax) return toast(`You can be attuned to ${p.attuneMax} items at once. End one first.`);
        it.attuned = !it.attuned; if (it.attuned) it.equipped = true; break;
      }
      case 'itemAttack': {
        const it = c.inventory.find(x => x.id == id), d = itemDef(it), base = $('base-' + id).value.trim(), wi = F.WEAPONS[base];
        if (!wi) { toast('Pick the kind of weapon it is from the list, such as Longsword.'); return $('base-' + id).focus(); }
        const name = (d.weapon || {}).base || d.name.includes(base) ? d.name : `${d.name} ${base}`, ranged = wi.range !== 'melee';   // the engine finds the item by its name inside the weapon's
        (c.weapons = c.weapons || []).push({ id: uid(), name, ability: ranged ? 'dex' : 'str', dmgDice: wi.dice, dmgType: wi.type, isProf: true, range: ranged ? 'ranged' : 'melee' });
        toast(`<b>${esc(name)}</b> is now an attack on the Play page.`); break;
      }
      case 'cond': c.conditions = c.conditions || {}; c.conditions[b.dataset.k] = !c.conditions[b.dataset.k]; break;
      case 'poolHeal': {   // spend points (or dice) from a healing pool on yourself; for someone else, lower the number and use their Heal box
        const t = c.trackers.find(x => x.id == id), n = Math.max(0, parseInt($('pool-' + id).value, 10) || 0), d = (P(c).list.find(x => !x.item && x.name === b.dataset.n) || {}).def || {};
        if (!n) return $('pool-' + id).focus(); if (n > left(t)) return toast(`<b>${esc(t.name)}</b>: only ${left(t)} left.`);
        if (d.poolDie && !auto()) { t.used = (+t.used || 0) + n; toast(`<b>${esc(t.name)}</b>: roll <b>${n}${d.poolDie}</b> and add it with the Heal button.`); break; }
        const r = d.poolDie ? T.roll(n + d.poolDie) : { total: n, text: '' }; t.used = (+t.used || 0) + n;
        if (+c.hp === 0) c.deathSaves = { successes: 0, failures: 0 }; T.applyHeal(c, r.total);
        const msg = `<b>${esc(t.name)}</b> heals ${esc(c.name || 'you')} for <b>${r.total}</b>${r.text ? ` <span class="muted">(${esc(r.text)})</span>` : ''} → ${c.hp}/${c.maxHp} HP`; log(msg); toast(msg); break;
      }
      case 'use': { const t = c.trackers.find(x => x.id == id); const left = +t.max - (+t.used || 0); t.used = +b.dataset.i < left ? +t.max - +b.dataset.i : +t.max - +b.dataset.i - 1; break; }
      case 'slot': { const s = c.spellSlots[b.dataset.lv]; const left = s.max - s.used; s.used = +b.dataset.i < left ? s.max - +b.dataset.i : s.max - +b.dataset.i - 1; break; }
      case 'rest': rest(b.dataset.kind); break;
      case 'export': return exportSave();
      case 'newChar': return window.Creator.open(addHero);
      case 'sidekick': return window.Creator.sidekick(T.level(c), addHero);
      case 'levelUp':
        if (c.build) return window.Creator.levelUp(c, (sheet, riders) => { HERO().char = sheet; syncRiders(riders); toast(`<b>${esc(sheet.name)}</b> is now level ${sheet.level}.`); render(); });
        if (c.sidekick && +c.level < 20) { window.Build.sidekickLevel(c, +c.level + 1); toast(`<b>${esc(c.name)}</b> is now level ${c.level}. Add its new class features under Edit.`); break; }
        toast('This sheet was typed in or imported, so change its level, HP and features under Edit.'); return openEdit();
      case 'pickSpells': return window.Creator.spells(c, sheet => { HERO().char = sheet; render(); });
      case 'packs': return window.Packs.open();
      case 'companion': return openCreatures('companion');
      case 'wildShape': return openCreatures('wild');
      case 'creaturePick': return pickCreature(b.dataset.k);
      case 'leaveForm': leaveForm(); break;
      case 'hero': S.active = +b.dataset.i; window.scrollTo(0, 0); break;
      case 'removeHero': if (!confirm(`Remove ${c.name || 'this hero'}? Export first if you want to keep a copy.`)) return;
        S.roster.splice(S.active, 1); if (!S.roster.length) S.roster.push({ char: blankChar(), riders: [] }); S.active = 0; break;
      case 'itemAdd': {
        const n = $('itemName').value.trim(); if (!n) return $('itemName').focus();
        const it = { id: uid(), name: n, qty: Math.max(1, +$('itemQty').value || 1) }; (c.inventory = c.inventory || []).push(it);
        if ((itemDef(it) || {}).attune) toast(`<b>${esc(n)}</b> needs attunement: tap Attune to switch it on.`); break;
      }
      case 'itemDel': c.inventory = c.inventory.filter(it => it.id != id); break;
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
      case 'endTurn': T.resetRiders(HERO().riders, 'turn');
        { const p = P(c), ended = HS.onTurnEnd(c, p, env()); S.round++; c.fxOn = (c.fxOn || []).filter(n => ((p.list.find(e => e.name === n) || { def: {} }).def.toggle || {}).endsOn !== 'nextTurn');
          const next = HS.onTurnStart(c, P(c), env()); log(`<b>End of turn.</b> Round ${S.round}.${noteHtml(ended.concat(next))}`); toast(`Turn over: once-a-turn features are ready again.${noteHtml(ended.concat(next))}`); } break;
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
      case 'castNow': pay(); toast(`<b>${esc(A.sp.name)}</b> is cast.`); return renderAttack();
      case 'nextHit': A.hit++; A.outcome = null; A.dmgDone = false; A.rollText = ''; return renderAttack();
      case 'saveRoll': {
        pay(); const n = atkNow(), ab = A.def.save, bonus = (n.m.saves || {})[ab] != null ? n.m.saves[ab] : T.mod(n.m.abilities[ab]), r = T.rollD20(bonus);
        A.outcome = r.total >= n.dc ? 'saved' : 'fail';
        A.rollText = `${ABN[ab]} save <b>${r.total}</b> <span class="muted">(d20 ${r.nat} ${T.sign(bonus)}) vs DC ${n.dc}</span>`;
        log(`<b>${esc(n.name)}</b> on ${esc(targetNow().name)}: ${A.rollText} ${A.outcome === 'saved' ? 'saved' : 'failed'}`);
        return renderAttack();
      }
      case 'adv': A.adv = b.dataset.v; return renderAttack();
      case 'atkRoll': {
        pay(); const n = atkNow(), bonus = n.bonus, r0 = T.rollD20(bonus, A.adv), t = targetNow();
        const r = t ? HS.onD20(c, P(c), env(), 'attack', r0, { dc: +t.ac, spell: !!A.sp }) : Object.assign({ note: '' }, r0);   // Peerless Aim, Lucky...
        A.nat = r.nat; A.outcome = r.forceHit && r.nat < n.crit ? 'hit' : T.attackOutcome(r.nat, r.total, t ? t.ac : null, n.crit);
        A.rollText = `Attack <b>${r.total}</b> <span class="muted">(d20 ${r0.rolls.join('/')} ${T.sign(bonus)})</span>${noteHtml([r.note])}`;
        log(`<b>${esc(n.name)}</b>${t ? ` vs ${esc(t.name)}` : ''}: ${A.rollText} ${A.outcome}`);
        if (A.outcome === 'miss') graze();
        return renderAttack();
      }
      case 'atkSet': pay(); A.outcome = b.dataset.v; if (A.outcome === 'miss') { log(`<b>${esc((A.w || A.sp).name)}</b> misses.`); graze(); } return renderAttack();
      case 'pick': {   // one option per rider; a rider with multi (Improved Cunning Strike) takes up to that many
        const i = +b.dataset.i, had = A.picks.some(p => p.id == id && p.i === i), r = HERO().riders.find(x => x.id == id) || {};
        const mine = A.picks.filter(p => p.id == id && p.i !== i);
        A.picks = A.picks.filter(p => p.id != id).concat(r.multi ? mine.slice(-(r.multi - 1) || mine.length) : []); if (!had) A.picks.push({ id: +id, i });
        return renderAttack();
      }
      case 'dmgRoll': {
        const rolls = atkNow().parts.map(x => ({ ...T.roll(x.dice, { crit: A.outcome === 'crit' }), label: x.label }));
        return finishDamage(rolls.reduce((s, r) => s + r.total, 0), rolls.map(r => `${esc(r.label)} ${r.text}`).join('; '), rolls[0]);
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
    else if (t.dataset && t.dataset.pool) { const x = C().trackers.find(y => y.id == t.dataset.pool); if (x) { x.used = +x.max - Math.max(0, Math.min(+x.max, parseInt(t.value, 10) || 0)); render(); } }
    else if (t.id === 'atkTarget') { A.targetId = t.value; renderAttack(); }
    else if (t.id === 'castSlot') { A.free = t.value === 'free'; A.slot = A.free ? 0 : +t.value; renderAttack(); }
    else if (t.id === 'castHigh') { A.high = t.checked; renderAttack(); }
    else if (t.id === 'castAlly') { A.ally = +t.value; renderAttack(); }
    else if (t.id === 'importFile' && t.files[0]) importSave(t.files[0]);
  });
  document.addEventListener('input', ev => {
    if (ev.target.id === 'crQ2' && pickFor) { pickFor.q = ev.target.value; openCreatures(pickFor.kind); const i = $('crQ2'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  });
  $('dlg').addEventListener('close', () => { A = null; $('dlgBody').innerHTML = ''; render(); });

  window.TrackerApp = { state: () => S, render, toast };
  render();
})();
