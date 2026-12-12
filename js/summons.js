// =====================================================================
// SUMMONS: familiars, steeds and summoned creatures on the party's side (PHB 2024 spells, SRD 5.2.1)
// ---------------------------------------------------------------------
// Casting one of these spells opens a window to choose what comes; the creature joins the party as a member played by
// the computer (🤖, switch it to 🎮 to play it yourself) with its stat block: Armor Class, Hit Points, Speed, ability
// scores, its attacks with their own bonus and damage (Multiattack too), its other actions as buttons. It is a party
// member in every way that matters in a fight: on the map, in the initiative order, a target for monsters and for your
// healing and buffs. It keeps its Beast-form machinery from js/wildshape.js (S.fx.wild.summon on its sheet).
//   Find Familiar        a Beast of Challenge Rating 0 (Bat, Cat, Owl, Raven...). It rolls its own Initiative and can't
//                        attack. One at a time: casting again changes its form.
//   Find Steed           the Otherworldly Steed (Celestial, Fey or Fiend): AC 10 + spell level, 5 + 10 per level Hit
//                        Points, Speed 60 (Fly 60 at level 4+), Otherworldly Slam (your spell attack, 1d8 + level of
//                        Radiant, Psychic or Necrotic), its type's Bonus Action. One at a time; it shares your Initiative
//                        and acts right after you, and disappears if you die.
//   Giant Insect         a centipede, spider or wasp (Concentration): the spell's stat block at the slot's level.
//   Summon Dragon        the Draconic Spirit (Concentration); you have Resistance to the damage type you chose for it.
//   Animate Objects      Animated Objects (Concentration): as many as your spellcasting modifier allows (a Large one
//                        counts as two, a Huge one as three).
//   Animate Dead         a Skeleton or a Zombie (two more for each slot level above 3). Own Initiative.
//   Create Undead        Ghouls (Ghasts, Wights or Mummies with a higher slot). Own Initiative.
// A spell's creature takes its turn right after its caster's unless it rolls its own Initiative. It disappears at 0 Hit
// Points, when the Concentration on its spell ends, or when dismissed (its 🪄 Dismiss button, or Remove in the party bar).
// Commanding: the 🗣️ Command button (a Bonus Action on the caster's turn) lets the creatures of Giant Insect, Summon Dragon,
// Animate Objects, Animate Dead and Create Undead act on their next turn; an Auto one that wasn't commanded takes the Dodge
// action instead. A caster played by the computer commands its creatures without spending anything (shortcut).
// Not covered: a familiar delivering touch spells and sharing senses, the steed's healing link, the 24-hour
// control of undead, a dragon's breath and a steed's or insect's Bonus Action rolled for you (their buttons print the
// save DC and damage to apply). Riding a steed: js/mounts.js, which also adds bought animals as members of kind 'mount'.
//   Summons.SPELLS, Summons.block(slug), Summons.summon(spell, choice, ctx), Summons.pick(spell, ctx), Summons.list(ownerId),
//   Summons.dismiss(memberId, why), Summons.sweep(), Summons.sizeOf(memberId), Summons.chipHTML(memberId), Summons.extras()
// State: P.members[i].summon = { owner, spell, slug, conc, own (rolls its own Initiative), size, kind }.
// =====================================================================
(function () {
  if (typeof P === 'undefined' || !window.WildShape || !window.SRDEngine) return;
  const X = window.Summons = {};
  const n = v => parseInt(v) || 0;
  const capS = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const who = () => ($('charName') && $('charName').value) || 'You';
  const crNum = s => { const m = /^(\d+)\/(\d+)$/.exec(String(s)); return m ? +m[1] / +m[2] : parseFloat(s) || 0; };
  const mon = slug => { try { return SRDEngine.lookupMonster(slug); } catch (e) { return null; } };

  // ---------- the spells' own stat blocks (the slug carries everything they depend on) ----------
  // summon:steed:<level>:<celestial|fey|fiend>:<atk>:<dc>   summon:dragon:<level>:<type>:<atk>:<dc>
  // summon:insect:<level>:<centipede|spider|wasp>:<atk>:<dc>  summon:object:<tiny..huge>:<level>:<atk>:<mod>
  const atk = (name, toHit, dmg, o = {}) => Object.assign({ name, toHit, kind: o.range ? 'ranged' : 'melee', reach: o.reach || 5, range: o.range || null, damage: dmg, text: o.text || '' }, o.on ? { onHit: o.on } : {});
  const sv = (name, text) => ({ name, text });
  X.block = slug => {
    const p = String(slug || '').split(':'); if (p[0] !== 'summon') return null;
    const L = n(p[2]);
    if (p[1] === 'steed') {
      const t = ['celestial', 'fey', 'fiend'].includes(p[3]) ? p[3] : 'celestial', hit = n(p[4]), dc = n(p[5]);
      const dt = { celestial: 'radiant', fey: 'psychic', fiend: 'necrotic' }[t];
      const bonus = { celestial: sv('Healing Touch', `One creature within 5 feet of the steed regains 2d8 + ${L} Hit Points.`), fey: sv('Fey Step', 'The steed teleports, along with its rider, to an unoccupied space of your choice up to 60 feet away from itself.'), fiend: sv('Fell Glare', `Wisdom Saving Throw: DC ${dc}, one creature within 60 feet the steed can see. Failure: the target has the Frightened condition until the end of your next turn.`) }[t];
      return { name: 'Otherworldly Steed', cr: '0', size: 'Large', type: capS(t), ac: 10 + L, hp: 5 + 10 * L, speed: { walk: 60, fly: L >= 4 ? 60 : 0 },
        abilities: { str: 18, dex: 12, con: 14, int: 6, wis: 12, cha: 8 }, senses: 'Passive Perception 11',
        traits: [{ name: 'Life Bond', text: 'When you regain Hit Points from a level 1+ spell, the steed regains the same number of Hit Points if you are within 5 feet of it.' }],
        actions: [atk('Otherworldly Slam', hit, [{ dice: `1d8+${L}`, type: dt }])], bonusActions: [bonus] };
    }
    if (p[1] === 'dragon') {
      const dt = ['acid', 'cold', 'fire', 'lightning', 'poison'].includes(p[3]) ? p[3] : 'fire', hit = n(p[4]), dc = n(p[5]), k = Math.floor(L / 2);
      return { name: 'Draconic Spirit', cr: '0', size: 'Large', type: 'Dragon', ac: 14 + L, hp: 50 + 10 * Math.max(0, L - 5), speed: { walk: 30, fly: 60, swim: 30 },
        abilities: { str: 19, dex: 14, con: 17, int: 10, wis: 14, cha: 14 }, senses: 'Blindsight 30 ft.; Darkvision 60 ft.; Passive Perception 12',
        resist: ['acid', 'cold', 'fire', 'lightning', 'poison'], condImmune: ['charmed', 'frightened', 'poisoned'],
        traits: [{ name: 'Shared Resistances', text: `You have Resistance to ${capS(dt)} damage until the spell ends.` }],
        actions: [{ name: 'Multiattack', text: `The spirit makes ${WORD[k] || k} Rend attacks, and it uses Breath Weapon.` }, atk('Rend', hit, [{ dice: `1d6+${4 + L}`, type: 'piercing' }], { reach: 10 }),
          { name: 'Breath Weapon', text: `Dexterity Saving Throw: DC ${dc}, each creature in a 30-foot Cone. Failure: 2d6 ${capS(dt)} damage. Success: half damage.` }] };
    }
    if (p[1] === 'insect') {
      const f = ['centipede', 'spider', 'wasp'].includes(p[3]) ? p[3] : 'spider', hit = n(p[4]), dc = n(p[5]), k = Math.floor(L / 2);
      const acts = [{ name: 'Multiattack', text: `The insect makes ${WORD[k] || k} attacks.` }, atk('Poison Jab', hit, [{ dice: `1d6+${3 + L}`, type: 'piercing' }, { dice: '1d4', type: 'poison' }], { reach: 10 })];
      if (f === 'spider') acts.push(atk('Web Bolt', hit, [{ dice: `1d10+${3 + L}`, type: 'bludgeoning' }], { range: [60, 60], on: "The target's Speed is reduced to 0 until the start of the insect's next turn." }));
      return { name: `Giant ${capS(f)}`, cr: '0', size: 'Large', type: 'Beast', ac: 11 + L, hp: 30 + 10 * Math.max(0, L - 4), speed: { walk: 40, climb: 40, fly: f === 'wasp' ? 40 : 0 },
        abilities: { str: 17, dex: 13, con: 15, int: 4, wis: 14, cha: 3 }, senses: 'Darkvision 60 ft.; Passive Perception 12',
        traits: [{ name: 'Spider Climb', text: 'The insect can climb difficult surfaces, including along ceilings, without needing to make an ability check.' }],
        actions: acts, bonusActions: f === 'centipede' ? [sv('Venomous Spew', `Constitution Saving Throw: DC ${dc}, one creature the insect can see within 10 feet. Failure: the target has the Poisoned condition until the start of the insect's next turn.`)] : [] };
    }
    if (p[1] === 'object') {
      const sz = ['tiny', 'small', 'medium', 'large', 'huge'].includes(p[2]) ? p[2] : 'medium', Lv = n(p[3]), hit = n(p[4]), mod = n(p[5]), up = Math.max(0, Lv - 5);
      const dice = sz === 'huge' ? `${2 + up}d12+${3 + mod}` : sz === 'large' ? `${2 + up}d6+${3 + mod}` : `${1 + up}d4+3`;
      return { name: `Animated Object (${capS(sz)})`, cr: '0', size: capS(sz), type: 'Construct', ac: 15, hp: sz === 'huge' ? 40 : sz === 'large' ? 20 : 10, speed: { walk: 30 },
        abilities: { str: 16, dex: 10, con: 10, int: 3, wis: 3, cha: 1 }, senses: 'Blindsight 30 ft.; Passive Perception 6',
        immune: ['poison', 'psychic'], condImmune: ['charmed', 'exhaustion', 'frightened', 'paralyzed', 'poisoned'],
        actions: [atk('Slam', hit, [{ dice, type: 'force' }])] };
    }
    return null;
  };
  WildShape.resolvers.push(X.block);

  // ---------- the spells ----------
  const familiars = () => { try { return SRDEngine.findMonsters('').filter(m => m.type === 'Beast' && crNum(m.cr) === 0).sort((a, b) => a.name.localeCompare(b.name)); } catch (e) { return []; } };
  const OBJ = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3 };
  X.SPELLS = {
    'Find Familiar': { one: 'familiar', own: true, noAttack: true },
    'Find Steed': { one: 'steed' },
    'Giant Insect': { conc: true },
    'Summon Dragon': { conc: true },
    'Animate Objects': { conc: true },
    'Animate Dead': { own: true },
    'Create Undead': { own: true }
  };
  // How many undead a slot raises (Create Undead: ghouls, or fewer of the stronger kinds).
  const undeadFor = (spell, L) => {
    if (spell === 'Animate Dead') return { skeleton: 1 + 2 * Math.max(0, L - 3), zombie: 1 + 2 * Math.max(0, L - 3) };
    const o = { ghoul: L >= 9 ? 6 : L >= 8 ? 5 : L >= 7 ? 4 : 3 };
    if (L >= 8) { o.ghast = L >= 9 ? 3 : 2; o.wight = o.ghast; }
    if (L >= 9) o.mummy = 2;
    return o;
  };
  X.undeadFor = undeadFor;
  // What the spell's caster brings to the stat block: level, spell attack, save DC, spellcasting modifier.
  const casterCtx = slot => {
    const ab = $('spellAbility') ? $('spellAbility').value : '', sc = window.Spells && Spells.scroll;
    const mod = ab ? abilMod(ab) : 0;
    return { slot, owner: P.activeId, atk: sc && sc.atk != null ? sc.atk : profBonus() + mod + (typeof spellAtkBonus === 'function' ? spellAtkBonus() : 0), dc: sc && sc.dc ? sc.dc : (typeof spellDC === 'function' ? spellDC() : 8 + profBonus() + mod), mod: Math.max(0, mod) };
  };
  X.casterCtx = casterCtx;

  // ---------- the creatures ----------
  const members = () => P.members.filter(m => m.summon);
  X.list = ownerId => members().filter(m => ownerId === undefined || String(m.summon.owner) === String(ownerId));
  const SIZE = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
  X.sizeOf = id => { const m = P.members.find(x => x.id === String(id)); return m && m.summon ? (SIZE[String(m.summon.size || '').toLowerCase()] || 1) : 1; };
  function newId() { let k = 1; while (memberById(`pc-s${k}`)) k++; return `pc-s${k}`; }
  function sheetFor(slug, o) {
    const f = WildShape.formOf(slug); if (!f) return null;
    const M = o.block || X.block(slug) || mon(slug) || {};
    const ab = Object.assign({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, M.abilities || {});
    const hp = n(o.hp) || n(M.hp) || 1, L = n(o.level) || 1;
    const effects = [];
    const res = [].concat(M.resist || []), imm = [].concat(M.immune || []), ci = [].concat(M.condImmune || M.conditionImmune || []);
    if (res.length || imm.length || ci.length) effects.push({ name: f.name, mods: Object.assign({ name: f.name }, res.length ? { resist: res } : {}, imm.length ? { immuneDamage: imm } : {}, ci.length ? { immune: ci } : {}), perm: true });
    const weapons = o.noAttack ? [] : f.attacks.map(a => { const w = WildShape.row(slug, a); if (w) w.beast.src = 'stat block'; return w; }).filter(Boolean);
    return {
      version: 3, name: o.name || f.name, level: String(L), appliedLevel: L, className: '', subClass: '', race: '', bg: '',
      hp: String(hp), maxHp: String(hp), tempHp: '0', ac: String(f.ac), speed: WildShape.speedText(f.speed), hitDice: 'd8', autoHP: false,
      senses: f.senses.join(', '), notes: `Summoned by ${o.ownerName || 'its caster'} (${o.spell}).${imm.length ? ` Immune to ${imm.join(', ')} damage.` : ''}`,
      stats: Object.fromEntries(Object.entries(ab).map(([k, v]) => [k, String(v)])), saves: {}, spellAbility: '',
      weapons, trackers: [], spells: [], inventory: [], skills: {}, expertise: {}, passiveBuffs: [], conditions: {}, exhaustion: 0, effects, feats: [], choices: {},
      deathSaves: { successes: 0, failures: 0 }, hitDiceUsed: 0, spellSlots: Array.from({ length: 10 }, () => ({ max: 0, used: 0 })),
      fx: { wild: { slug, name: f.name, own: { weapons: [], speed: '' }, summon: true } }
    };
  }
  // Adds one creature. o: { spell, owner, own (its own Initiative), conc, size, kind, name, hp, level, noAttack }
  function add(slug, o) {
    const d = sheetFor(slug, o); if (!d) { logMsg(`⚠️ No stat block found for ${slug}.`); return null; }
    if (P.activeId === o.owner) saveData();
    const m = { id: newId(), control: 'auto', data: d, summon: { owner: o.owner, spell: o.spell, slug, conc: !!o.conc, own: !!o.own, size: o.size || WildShape.formOf(slug).size, kind: o.kind || '' } };
    P.members.push(m);
    if (S.combat && S.combat.active) {
      const cur = S.combat.order[S.combat.turn];
      if (o.own) { const r = die(20), b = Math.floor((n(d.stats.dex) - 10) / 2); S.combat.order.push({ id: m.id, init: r + b }); logMsg(`➕ ${d.name} rolls Initiative: d20(${r}) ${fmtMod(b)} = ${r + b}.`); }
      else S.combat.order.push({ id: m.id, init: initOf(o.owner) });
      sortOrder(); S.combat.turn = Math.max(0, S.combat.order.indexOf(cur));
    }
    return m;
  }
  const initOf = id => { const e = (S.combat.order || []).find(x => String(x.id) === String(id)); return e ? e.init : 0; };
  X.add = (slug, o) => add(slug, o);   // js/mounts.js: a bought or owned animal
  X.done = () => done();
  const done = () => { if (typeof saveData === 'function') saveData(); if (typeof renderRoster === 'function') renderRoster(); if (window.BattleMap && BattleMap.on && BattleMap.on() && BattleMap.update) { try { BattleMap.update(); } catch (e) {} } if (window.Battle && Battle.render) Battle.render(); if (typeof renderPlay === 'function') renderPlay(); };

  // choice: Find Familiar { slug }, Find Steed { type }, Giant Insect { form }, Summon Dragon { type },
  // Animate Objects { sizes: ['medium', 'large'...] }, Animate Dead { slug: 'skeleton'|'zombie', n }, Create Undead { slug, n }.
  // ctx: { slot, owner, atk, dc, mod } (casterCtx). Returns the members added.
  X.summon = (spell, choice = {}, ctx) => {
    const S0 = X.SPELLS[spell]; if (!S0) return [];
    ctx = ctx || casterCtx(choice.slot || 0);
    const L = n(ctx.slot) || n((SRDEngine.findSpell(spell) || {}).level) || 1, owner = ctx.owner || P.activeId;
    const ownerName = (() => { const m = memberById(owner); return m ? memberName(m) : who(); })();
    const base = { spell, owner, ownerName, conc: !!S0.conc, own: !!S0.own, level: n((memberById(owner) || {}).data && memberById(owner).data.level) || (typeof charLevel === 'function' ? charLevel() : 1) };
    if (owner === P.activeId) base.level = charLevel();
    const out = [];
    if (S0.one) X.list(owner).filter(m => m.summon.kind === S0.one).forEach(m => X.dismiss(m.id, spell === 'Find Familiar' ? 'it takes a new form' : 'replaced by a new steed', true));
    if (spell === 'Find Familiar') {
      const pick = familiars().find(m => m.slug === choice.slug) || familiars().find(m => m.slug === 'owl') || familiars()[0]; if (!pick) return out;
      const m = add(pick.slug, Object.assign({}, base, { kind: 'familiar', noAttack: true, name: choice.name || `${pick.name} (familiar)`, hp: pick.hp })); if (m) out.push(m);
    } else if (spell === 'Find Steed') {
      const t = ['celestial', 'fey', 'fiend'].includes(choice.type) ? choice.type : 'celestial';
      const m = add(`summon:steed:${L}:${t}:${ctx.atk}:${ctx.dc}`, Object.assign({}, base, { kind: 'steed', name: choice.name || `Otherworldly Steed (${capS(t)})` })); if (m) out.push(m);
    } else if (spell === 'Giant Insect') {
      const f = ['centipede', 'spider', 'wasp'].includes(choice.form) ? choice.form : 'spider';
      const m = add(`summon:insect:${L}:${f}:${ctx.atk}:${ctx.dc}`, base); if (m) out.push(m);
    } else if (spell === 'Summon Dragon') {
      const t = ['acid', 'cold', 'fire', 'lightning', 'poison'].includes(choice.type) ? choice.type : 'fire';
      const m = add(`summon:dragon:${L}:${t}:${ctx.atk}:${ctx.dc}`, base); if (m) out.push(m);
      if (m && owner === P.activeId) { S.effects = (S.effects || []).filter(e => e.name !== 'Summon Dragon'); S.effects.push({ name: 'Summon Dragon', mods: { name: 'Summon Dragon', resist: [t] }, source: owner, conc: true, rounds: null }); }
    } else if (spell === 'Animate Objects') {
      let room = Math.max(1, ctx.mod || 1); const sizes = [].concat(choice.sizes || ['medium']);
      sizes.forEach(sz => { sz = OBJ[sz] ? sz : 'medium'; if (OBJ[sz] > room) return; room -= OBJ[sz]; const m = add(`summon:object:${sz}:${L}:${ctx.atk}:${ctx.mod}`, Object.assign({}, base, { size: capS(sz) })); if (m) out.push(m); });
    } else {
      const can = undeadFor(spell, L), k = Object.keys(can).includes(choice.slug) ? choice.slug : Object.keys(can)[0];
      const cnt = Math.max(1, Math.min(can[k], n(choice.n) || can[k]));
      const M = mon(k); if (!M) { logMsg(`⚠️ No ${k} in the monster data.`); return out; }
      for (let i = 0; i < cnt; i++) { const m = add(k, Object.assign({}, base, { name: cnt > 1 ? `${M.name} ${i + 1}` : M.name, hp: M.hp })); if (m) out.push(m); }
    }
    if (out.length) {
      const f0 = WildShape.formOf(out[0].summon.slug);
      logMsg(`🪄 **${out.length > 1 ? `${out.length} × ${f0.name.replace(/\s*\(.*\)$/, '')}` : out[0].data.name}** ${out.length > 1 ? 'appear' : 'appears'} (${spell}): AC ${f0.ac}, ${out[0].data.maxHp} HP, Speed ${out[0].data.speed}. ${S0.noAttack ? 'A familiar can\'t attack. ' : ''}${S0.own ? 'It rolls its own Initiative' : 'It takes its turn right after its caster\'s'}${S0.conc ? '; it lasts while the Concentration does' : ''}. The computer plays it (🤖 in the party bar: switch to 🎮 to play it yourself).`);
      done();
    }
    return out;
  };

  // ---------- choosing at the cast ----------
  X.pick = (spell, ctx) => {
    const L = n(ctx && ctx.slot) || n((SRDEngine.findSpell(spell) || {}).level) || 1;
    const go = c => { closeModal(); X.summon(spell, c, ctx); };
    const btn = (label, sub, data) => `<button class="modal-choice-btn" data-c='${esc(JSON.stringify(data))}'><strong>${esc(label)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</button>`;
    let body = '';
    if (spell === 'Find Familiar') body = familiars().map(m => btn(m.name, `AC ${m.ac}, ${m.hp} HP`, { slug: m.slug })).join('');
    else if (spell === 'Find Steed') body = [['celestial', 'Radiant; Healing Touch'], ['fey', 'Psychic; Fey Step'], ['fiend', 'Necrotic; Fell Glare']].map(([t, s]) => btn(capS(t), s, { type: t })).join('');
    else if (spell === 'Giant Insect') body = [['centipede', 'Venomous Spew'], ['spider', 'Web Bolt'], ['wasp', 'Fly 40 ft.']].map(([f, s]) => btn(`Giant ${capS(f)}`, s, { form: f })).join('');
    else if (spell === 'Summon Dragon') body = ['acid', 'cold', 'fire', 'lightning', 'poison'].map(t => btn(capS(t), 'its Breath Weapon, and your Resistance', { type: t })).join('');
    else if (spell === 'Animate Objects') {
      const room = Math.max(1, (ctx && ctx.mod) || 1);
      body = [['medium', room, 'Medium or smaller'], ['large', Math.floor(room / 2), 'Large'], ['huge', Math.floor(room / 3), 'Huge']].filter(x => x[1] > 0).map(([s, k, l]) => btn(`${k} × ${l}`, `${k} object${k > 1 ? 's' : ''}`, { sizes: Array(k).fill(s) })).join('');
    } else {
      const can = undeadFor(spell, L);
      body = Object.entries(can).map(([k, c]) => { const M = mon(k); return M ? btn(`${c} × ${M.name}`, `AC ${M.ac}, ${M.hp} HP each`, { slug: k, n: c }) : ''; }).join('');
    }
    openModal(`🪄 ${spell}`, `<p class="tiny muted">What comes${L ? ` (level ${L})` : ''}:</p><div style="max-height:55vh;overflow:auto">${body}</div><button class="modal-skip" data-skip="1">None</button>`);
    document.querySelectorAll('#modalContent [data-c]').forEach(b => { b.onclick = () => { let c = {}; try { c = JSON.parse(b.dataset.c); } catch (e) {} go(c); }; });
    const sk = document.querySelector('#modalContent [data-skip]'); if (sk) sk.onclick = () => closeModal();
  };
  // The cast itself (js/spellcast.js asks SpellFX): the slot is spent there; this opens the choice.
  if (window.SpellFX && SpellFX.of && SpellFX.cast) {
    const of0 = SpellFX.of, cast0 = SpellFX.cast, RULE = { summon: true, who: 'self', targets: 1, run: () => {} };
    SpellFX.of = i => (i && i.name && X.SPELLS[i.name] ? RULE : of0(i));
    SpellFX.cast = c => {
      if (!(c && c.i && X.SPELLS[c.i.name])) return cast0(c);
      const ctx = casterCtx(c.slot || n(c.i.level));
      c.lines.push(`🪄 Choose what ${c.i.name} brings.`);
      if (X.auto) X.summon(c.i.name, X.auto(c.i.name) || {}, ctx); else setTimeout(() => X.pick(c.i.name, ctx), 0);
      return true;
    };
  }

  // ---------- going away ----------
  X.dismiss = (id, why, quiet) => {
    const m = memberById(String(id)); if (!m || !m.summon) return false;
    const name = memberName(m);
    if (P.activeId === m.id) { const back = memberById(m.summon.owner) || P.members.find(x => !x.summon && x.id !== m.id); if (back) switchMember(back.id, true); }
    P.members = P.members.filter(x => x.id !== m.id);
    if (P.portraits) delete P.portraits[m.id];
    if (S.combat && S.combat.order) {
      const cur = S.combat.order[S.combat.turn], mine = !!(cur && cur.id === m.id && S.combat.active);
      const at = S.combat.turn;
      S.combat.order = S.combat.order.filter(o => o.id !== m.id);
      if (!mine) S.combat.turn = Math.max(0, S.combat.order.indexOf(cur));
      else if (S.combat.order.length) {           // gone on its own turn: the next one in the order starts
        S.combat.turn = at >= S.combat.order.length ? 0 : at; if (at >= S.combat.order.length) S.combat.round++;
        if (typeof announceTurn === 'function') setTimeout(() => { if (S.combat.active) announceTurn(); }, 0);
      }
    }
    if (m.summon.spell === 'Summon Dragon' && !X.list(m.summon.owner).some(x => x.summon.spell === 'Summon Dragon')) dropOwnerEffect(m.summon.owner, 'Summon Dragon');
    if (m.summon.kind === 'mount') logMsg(`🐎 ${name} ${why === '0 Hit Points' ? 'dies (0 Hit Points)' : `leaves the party${why ? ` (${why})` : ''}`}.`);
    else logMsg(`🪄 ${name} ${quiet ? 'goes' : 'disappears'}${why ? ` (${why})` : ''}.`);
    done(); return true;
  };
  const dropOwnerEffect = (owner, name) => {
    if (String(owner) === String(P.activeId)) S.effects = (S.effects || []).filter(e => e.name !== name);
    else { const o = memberById(owner); if (o && o.data) o.data.effects = (o.data.effects || []).filter(e => e.name !== name); }
  };
  const hpOf = m => (m.id === P.activeId ? n($('charHP').value) : n((m.data || {}).hp));
  let busy = false, timer = null;
  // later, never in the middle of an attack or a rest that is still switching sheets
  const soon = () => { clearTimeout(timer); timer = setTimeout(X.sweep, 0); };
  X.soon = soon;
  X.sweep = () => {
    if (busy) return; busy = true;
    try {
      members().forEach(m => {
        if (hpOf(m) <= 0) return X.dismiss(m.id, '0 Hit Points');
        const o = memberById(m.summon.owner);
        if (!o) return X.dismiss(m.id, m.summon.kind === 'mount' ? 'its owner left' : 'its caster is gone');
        if (m.summon.kind === 'steed' && typeof memberDead === 'function' && memberDead(o)) return X.dismiss(m.id, 'its caster died');
        if (m.summon.conc) { const c = o.id === P.activeId ? S.concentration : (o.data || {}).concentration; if (!c || c.spell !== m.summon.spell) return X.dismiss(m.id, `${m.summon.spell} ended`); }
      });
    } catch (e) { console.error('Summons.sweep', e); } finally { busy = false; }
  };
  // A Concentration ends: its creatures go at once.
  if (window.SpellFX && SpellFX.concEnded) { const ce = SpellFX.concEnded; SpellFX.concEnded = function () { const r = ce.apply(this, arguments); soon(); return r; }; }
  ['hpChanged', 'endCombat', 'takeLongRest', 'nextTurn'].forEach(k => wrap(k, function (o, a) { const r = o.apply(this, a); soon(); return r; }));
  // Initiative: a creature that shares its caster's count comes right after the caster.
  wrap('sortOrder', function (o, a) {
    const r = o.apply(this, a);
    try {
      const ord = S.combat.order; if (!ord || !ord.length || !members().length) return r;
      const tail = [];
      members().forEach(m => { if (m.summon.own) return; const e = ord.find(x => x.id === m.id); if (e) { e.init = initOf(m.summon.owner); tail.push(e); } });
      if (!tail.length) return r;
      const rest = ord.filter(x => !tail.includes(x)), out = [];
      rest.forEach(x => { out.push(x); tail.filter(t => String(memberById(t.id).summon.owner) === String(x.id)).forEach(t => out.push(t)); });
      tail.forEach(t => { if (!out.includes(t)) out.push(t); });
      ord.splice(0, ord.length, ...out);
    } catch (e) { console.error('Summons order', e); }
    return r;
  });
  // After a turn: entries of creatures that are gone come out of the order.
  wrap('nextTurn', function (o, a) {
    const r = o.apply(this, a);
    try { if (S.combat && S.combat.active) { const cur = S.combat.order[S.combat.turn]; const keep = S.combat.order.filter(x => !isMemberId(x.id) || memberById(x.id) || x === cur); if (keep.length !== S.combat.order.length) { S.combat.order = keep; S.combat.turn = Math.max(0, keep.indexOf(cur)); } } } catch (e) {}
    return r;
  });
  // Remove in the party bar dismisses it (a summoned creature isn't kept among the saved characters).
  wrap('removeMember', function (o, a) { const m = memberById(a[0]); if (m && m.summon) return X.dismiss(m.id, 'dismissed'); return o.apply(this, a); });

  // ---------- on screen ----------
  X.chipHTML = id => {
    const m = memberById(String(id)); if (!m || !m.summon) return '';
    const o = memberById(m.summon.owner), f = WildShape.formOf(m.summon.slug);
    if (m.summon.kind === 'mount') return `<span class="chip chip-good" title="${esc(`${o ? memberName(o) + "'s" : 'A'} mount: AC ${f ? f.ac : '?'}, Speed ${f ? WildShape.speedText(f.speed) : '?'}.`)}">🐎 Mount</span>`;
    const tip = `${m.summon.spell}${o ? ` (${memberName(o)})` : ''}: AC ${f ? f.ac : '?'}, Speed ${f ? WildShape.speedText(f.speed) : '?'}. ${f ? f.traits.map(t => `${t.name}: ${t.text}`).join(' ') : ''}`;
    return `<span class="chip chip-good" title="${esc(tip)}">🪄 ${esc(m.summon.spell)}</span>`;
  };
  // ---------- commanding: a Bonus Action, or the creature only Dodges (Giant Insect, Summon Dragon, Animate Objects, the undead) ----------
  const COMMANDED = ['Giant Insect', 'Summon Dragon', 'Animate Objects', 'Animate Dead', 'Create Undead'];
  const obeys = m => !!(m && m.summon && COMMANDED.includes(m.summon.spell));
  X.command = () => {
    const list = X.list(P.activeId).filter(obeys); if (!list.length) return false;
    list.forEach(m => { m.summon.cmd = true; });
    logMsg(`🗣️ ${who()} ${verbFor(who(), 'commands')} ${list.map(m => memberName(m)).join(', ')} (Bonus Action): ${list.length > 1 ? 'they act' : 'it acts'} on ${list.length > 1 ? 'their' : 'its'} next turn.`);
    saveData(); return true;
  };
  // An Auto creature that wasn't commanded takes the Dodge action (its owner played by the computer commands it).
  const auto0 = window.autoPCTurn;
  if (typeof auto0 === 'function') window.autoPCTurn = function (...a) {
    try {
      const m = typeof activeMember === 'function' ? activeMember() : null, owner = m && m.summon ? memberById(m.summon.owner) : null;
      if (S.combat.active && m && m.control === 'auto' && obeys(m) && (parseInt($('charHP').value) || 0) > 0) {
        if (m.summon.cmd || (owner && owner.control === 'auto')) delete m.summon.cmd;
        else {
          logMsg(`🛡️ ${memberName(m)} has no command from ${owner ? memberName(owner) : 'its caster'} this turn.`);
          if (window.Battle && Battle.standard) Battle.standard('dodge');
          endTurnSoon(); return;
        }
      }
    } catch (x) { console.error('Summons.command', x); }
    return auto0.apply(this, a);
  };
  X.extras = () => {
    const out = [], me = memberById(P.activeId);
    if (S.combat.active && X.list(P.activeId).some(obeys)) { const l = X.list(P.activeId).filter(obeys), w = l.filter(m => !m.summon.cmd);
      out.push({ id: 'fx:Command summons', name: 'Command', cost: 'bonus', own: true, icon: '🗣️', why: w.length ? '' : 'already commanded', text: `Bonus Action: command ${l.map(m => memberName(m)).join(', ')}. Without a command a creature of the spell takes the Dodge action on its turn.`, run: () => X.command() }); }
    const away = m => m.summon.kind === 'mount' ? { name: `Send ${memberName(m)} away`, text: `${memberName(m)} leaves the party.`, why: 'sent away' } : null;
    if (me && me.summon) out.push({ id: 'fx:Dismiss summon', name: away(me) ? 'Leave the party' : 'Dismiss', cost: 'free', own: true, icon: '🪄', text: away(me) ? away(me).text : `${memberName(me)} goes away (${me.summon.spell}).`, run: () => { X.dismiss(me.id, away(me) ? 'sent away' : 'dismissed'); return true; } });
    else X.list(P.activeId).forEach(m => { const a = away(m); out.push({ id: `fx:Dismiss ${m.id}`, name: a ? a.name : `Dismiss ${memberName(m)}`, cost: m.summon.kind === 'familiar' ? 'action' : 'free', own: true, icon: '🪄', text: a ? a.text : `${memberName(m)} goes away (${m.summon.spell}).`, run: () => { X.dismiss(m.id, a ? a.why : 'dismissed'); return true; } }); });
    return out;
  };
})();
