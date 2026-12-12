// =====================================================================
// SPELLS WITH RULES OF THEIR OWN (gap analysis must-have 8): spells that used to print their text only.
// Loaded after js/spellcast.js, which asks SpellFX for a spell's targets and lets it do the casting:
//   SpellFX.of(info)                    the special rule of a spell, or null
//   SpellFX.cast(ctx)                   ctx {s, i, slot, targets, lines, conc}: true when it handled the spell
// Hooks called from elsewhere:
//   SpellFX.resist()                    damage types the character on screen resists through a spell (js/features-ui.js)
//   SpellFX.onHit(foe, melee)           a monster's attack hit the character on screen: Mirror Image, Armor of Agathys (js/combat.js)
//   SpellFX.afterDamage()               after that hit's damage: Armor of Agathys ends with its Temporary Hit Points
//   SpellFX.dropToZero()                Death Ward: 1 HP instead of 0 (js/combat.js)
//   SpellFX.acted(why)                  the character on screen attacked or cast a spell: Invisibility ends (js/combat.js, js/spellcast.js)
//   SpellFX.concEnded(spell, casterId)  a concentration spell ended: its conditions come off (js/spellcast.js)
// Temporary Hit Points:   False Life, Armor of Agathys, Power Word Fortify
// Conditions on allies:   Invisibility (ends when its target attacks or casts), Greater Invisibility
// Defences:               Mirror Image, Death Ward, Stoneskin, Protection from Energy
// Cures:                  Lesser Restoration, Greater Restoration, Revivify, Raise Dead, Resurrection, True Resurrection
// Movement:               Misty Step, Fly
// Areas:                  Darkness, Fog Cloud (the light of those inside: js/light.js), Silence
// Ending spells:          Dispel Magic (the spells monsters put on a hero)
// Weapons:                Magic Weapon, Shillelagh, True Strike, Divine Favor (+1d4 Radiant on weapon hits)
// Marks and curses:       Hunter's Mark (the mark the Ranger features use), Hex (+1d6 Necrotic on your hits, moved with a Bonus Action)
// On the sheet:           Heroism (Temporary Hit Points each turn), Aid (Hit Point maximum); Mage Armor, Barkskin and Longstrider are
//                         read from their effects by js/features-ui.js (AC and Speed)
// More hooks:
//   SpellFX.weapon(wp, w, p)            a weapon's attack profile with Magic Weapon, Shillelagh or True Strike on it (js/features-ui.js)
//   SpellFX.hitParts(foe, crit)         extra damage of a hit with an attack roll: True Strike, Hex (js/features-ui.js, js/spellcast.js)
//   SpellFX.extras(target)              Bonus Action buttons: Move Hex (js/features-ui.js)
//   SpellFX.immune(cond)                a spell keeps the character on screen from a condition: Heroism (js/features-ui.js)
//   SpellFX.aidBonus()                  Hit Points Aid added to the maximum of the character on screen (js/features-ui.js)
// =====================================================================
(function () {
  const X = window.SpellFX = {};
  const SP = () => window.Spells;
  const slugOf = n => String(n || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const isActive = id => id === P.activeId;
  const dataOf = id => { const m = memberById(id); return m ? m.data : null; };
  const nameOf = id => { const m = memberById(id); return m ? memberName(m) : '?'; };
  const condsOf = id => isActive(id) ? S.conditions : (d => d ? (d.conditions || (d.conditions = {})) : {})(dataOf(id));
  const effects = id => SP().effectsOf(id);
  const redraw = () => { if (typeof renderConditions === 'function') renderConditions(); if (typeof renderRoster === 'function') renderRoster(); if (typeof renderPlay === 'function') renderPlay(); };
  const hpOf = id => isActive(id) ? { hp: parseInt($('charHP').value) || 0, max: parseInt($('charMaxHP').value) || 0 } : (d => ({ hp: parseInt(d && d.hp) || 0, max: parseInt(d && d.maxHp) || 0 }))(dataOf(id));
  function addCond(id, name, source) { if (isActive(id)) setCondition(name, true, source, null, true); else condsOf(id)[name] = { source }; }
  function dropCond(id, name) { if (!condsOf(id)[name]) return false; if (isActive(id)) setCondition(name, false, 'manual', null, true); else delete condsOf(id)[name]; return true; }
  function giveTemp(id, n) {
    if (isActive(id)) { const el = $('charTempHP'), cur = parseInt(el.value) || 0; if (n > cur) { el.value = n; if (typeof hpChanged === 'function') hpChanged(true); return true; } return false; }
    const d = dataOf(id); if (!d) return false; if (n > (parseInt(d.tempHp) || 0)) { d.tempHp = String(n); return true; } return false;
  }
  // One question with buttons. Resolves with the picked option's value (the first option when the window is closed another way).
  function choose(title, note, options) {
    return new Promise(resolve => {
      if (options.length === 1) { resolve(options[0].value); return; }
      openModal(title, `${note ? `<p class="muted" style="margin-bottom:10px;">${esc(note)}</p>` : ''}` + options.map((o, i) => `<button class="modal-choice-btn" data-i="${i}"><strong>${esc(o.label)}</strong>${o.sub ? `<br><span class="muted">${esc(o.sub)}</span>` : ''}</button>`).join(''), () => resolve(options[0].value));
      document.querySelectorAll('#modalContent button.modal-choice-btn').forEach(b => b.onclick = () => { closeModal(); resolve(options[parseInt(b.dataset.i)].value); });
    });
  }
  const done = () => { saveData(); redraw(); if (window.Battle && Battle.render) Battle.render(); };

  // ---------------- the spells ----------------
  const ENERGY = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];
  const LESSER = ['blinded', 'deafened', 'paralyzed', 'poisoned'], GREATER = ['charmed', 'petrified'];
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
  const RULES = {
    'false-life': { who: 'self', run(c) { const r = rollDice('2d4+4'), n = r.total + 5 * Math.max(0, c.slot - 1); const got = giveTemp(P.activeId, n); c.lines.push(`🛡️ ${r.text}${c.slot > 1 ? ` + ${5 * (c.slot - 1)} (level ${c.slot} slot)` : ''} = **${n}** Temporary Hit Points${got ? '' : ' (you already have as many or more: they don\'t add up)'}.`); } },
    'armor-of-agathys': { who: 'self', run(c) { const n = 5 * Math.max(1, c.slot); giveTemp(P.activeId, n); SP().addEffect(P.activeId, { name: 'Armor of Agathys', mods: {}, source: P.activeId, rounds: 600, cold: n });
      c.lines.push(`🛡️ **${n}** Temporary Hit Points. While they last, a creature that hits you with a melee attack takes **${n} Cold** damage.`); } },
    'power-word-fortify': { who: 'allies', targets: 6, run(c) {
      const ids = c.targets.length ? c.targets : [P.activeId], each = Math.floor(120 / ids.length), extra = 120 - each * ids.length;
      ids.forEach((id, k) => { const n = each + (k < extra ? 1 : 0); giveTemp(id, n); c.lines.push(`🛡️ ${nameOf(id)}: **${n}** Temporary Hit Points.`); });
      if (ids.length > 1) c.lines.push('*(120 shared out evenly; change the numbers by hand to split them another way.)*'); } },
    'invisibility': { who: 'allies', targets: 1, upcastTargets: 1, run(c) { c.targets.forEach(id => { addCond(id, 'invisible', 'Invisibility'); c.lines.push(`👻 ${nameOf(id)} is **Invisible** until it attacks, deals damage or casts a spell.`); }); } },
    'greater-invisibility': { who: 'allies', targets: 1, run(c) { c.targets.forEach(id => { addCond(id, 'invisible', 'Greater Invisibility'); c.lines.push(`👻 ${nameOf(id)} is **Invisible** for the duration, even while attacking.`); }); } },
    'divine-favor': { who: 'self', run(c) { SP().addEffect(P.activeId, { name: 'Divine Favor', mods: {}, source: P.activeId, rounds: 10 }); c.lines.push('✨ For 1 minute, your weapon hits deal an extra 1d4 Radiant damage (added by the app).'); } },
    'mirror-image': { who: 'self', run(c) { SP().addEffect(P.activeId, { name: 'Mirror Image', mods: {}, source: P.activeId, rounds: 10, images: 3 }); c.lines.push('🪞 Three duplicates. When an attack hits you, a d6 is rolled for each one left: on a 3 or higher a duplicate is hit instead and vanishes.'); } },
    'death-ward': { who: 'allies', targets: 1, run(c) { c.targets.forEach(id => { SP().addEffect(id, { name: 'Death Ward', mods: {}, source: P.activeId, rounds: 4800, deathWard: true }); c.lines.push(`🕊️ ${nameOf(id)}: the first time it would drop to 0 Hit Points, it drops to 1 instead (8 hours).`); }); } },
    'stoneskin': { who: 'allies', targets: 1, run(c) { c.targets.forEach(id => { SP().addEffect(id, { name: 'Stoneskin', mods: { resist: ['bludgeoning', 'piercing', 'slashing'] }, source: P.activeId, conc: true, rounds: null }); c.lines.push(`🪨 ${nameOf(id)} has Resistance to Bludgeoning, Piercing and Slashing damage.`); }); } },
    'protection-from-energy': { who: 'allies', targets: 1, run(c) {
      const ids = c.targets.slice(), me = P.activeId;
      choose('✨ Protection from Energy', 'Resistance to which damage type?', ENERGY.map(t => ({ label: t, value: t.toLowerCase() }))).then(type => {
        if (!S.concentration || S.concentration.spell !== c.s.name || P.activeId !== me) return;      // the spell ended while the window was open
        ids.forEach(id => { SP().addEffect(id, { name: 'Protection from Energy', mods: { resist: [type] }, source: me, conc: true, rounds: null }); logMsg(`🌈 ${nameOf(id)} has Resistance to **${cap1(type)}** damage (Protection from Energy).`); });
        done();
      }); } },
    'lesser-restoration': { who: 'allies', targets: 1, run(c) { cure(c, LESSER, false); } },
    'greater-restoration': { who: 'allies', targets: 1, run(c) { cure(c, GREATER, true); } },
    'revivify': { who: 'allies', targets: 1, dead: true, run(c) {
      const id = c.targets[0], h = hpOf(id);
      if (h.hp > 0) { c.lines.push(`${nameOf(id)} is not dead: nothing happens (the slot is spent).`); return; }
      if (isActive(id)) { $('charHP').value = 1; S.deathSaves = { successes: 0, failures: 0 }; dropCond(id, 'unconscious'); if (typeof hpChanged === 'function') hpChanged(true); if (typeof renderDeathSaves === 'function') renderDeathSaves(); }
      else { const d = dataOf(id); d.hp = '1'; d.deathSaves = { successes: 0, failures: 0 }; if (d.conditions) delete d.conditions.unconscious; }
      c.lines.push(`🕊️ **${nameOf(id)} returns to life with 1 Hit Point.** (It must have died within the last minute; the diamond worth 300+ GP is consumed.)`); } },
    // Raise Dead, Resurrection, True Resurrection: an hour's casting, so not in a fight. Their diamonds: js/components.js.
    'raise-dead': { who: 'allies', targets: 1, dead: true, pre: c => notDead(c), run(c) { revive(c, { ordeal: 4, limit: 'dead no longer than 10 days, and not Undead when it died' }); } },
    'resurrection': { who: 'allies', targets: 1, dead: true, pre: c => notDead(c), run(c) { revive(c, { full: true, ordeal: 4, limit: 'dead no more than a century, not of old age, and not Undead when it died' }); } },
    'true-resurrection': { who: 'allies', targets: 1, dead: true, pre: c => notDead(c), run(c) { revive(c, { full: true, all: true, limit: 'dead no longer than 200 years, and not of old age' }); } },
    'misty-step': { who: 'self', run(c) { c.lines.push('💨 Teleport up to 30 feet to a space you can see. It is not movement: no Opportunity Attacks.'); teleport(30); } },
    // ----- weapons -----
    'magic-weapon': { who: 'allies', targets: 1,
      pre(c) { const id = c.targets[0] || P.activeId; return weaponsOf(id).some(plain) ? '' : `${nameOf(id)} has no nonmagical weapon on the sheet`; },
      run(c) {
        const id = c.targets[0] || P.activeId, plus = c.slot >= 6 ? 3 : c.slot >= 4 ? 2 : 1, me = P.activeId;
        choose(`✨ Magic Weapon: ${nameOf(id)}`, 'Which weapon?', weaponsOf(id).filter(plain).map(w => ({ label: w.name, value: w.id }))).then(wid => {
          const w = weaponsOf(id).find(x => x.id === wid); if (P.activeId !== me || !w) return;
          SP().addEffect(id, { name: 'Magic Weapon', mods: {}, source: me, rounds: 600, weapon: wid, plus });
          logMsg(`🗡️ ${nameOf(id)}'s **${w.name}** is a +${plus} magic weapon for 1 hour (Magic Weapon).`); done();
        }); } },
    'shillelagh': { who: 'self',
      pre() { return clubs().length ? '' : 'it needs a Club or Quarterstaff in hand'; },
      run(c) {
        const me = P.activeId;
        choose('✨ Shillelagh', 'Which weapon?', clubs().map(w => ({ label: w.name, value: w.id }))).then(wid => {
          const w = S.weapons.find(x => x.id === wid); if (P.activeId !== me || !w) return;
          SP().addEffect(me, { name: 'Shillelagh', mods: {}, source: me, rounds: 10, weapon: wid });
          const sa = abilityKey(); logMsg(`🌿 **${w.name}**: for 1 minute its damage die is ${shDie()}${sa ? ` and it attacks with ${sa.toUpperCase()} when that is better than Strength` : ''} (Shillelagh).`); done();
        }); } },
    'true-strike': { who: 'foes', targets: 1,
      pre(c) { const e = foeOf(c.targets[0]); if (!e) return 'it needs a target'; return strikeWeapons(e).length ? '' : `no weapon in hand reaches ${e.name}`; },
      run(c) {
        const e = foeOf(c.targets[0]), me = P.activeId, L = charLevel(), dice = L >= 17 ? '3d6' : L >= 11 ? '2d6' : L >= 5 ? '1d6' : '';
        choose('✨ True Strike: which weapon?', `One attack against ${e.name} with your spellcasting ability${dice ? `, +${dice} Radiant on a hit` : ''}.`, strikeWeapons(e).map(w => ({ label: w.name, value: w.id }))).then(wid => {
          if (P.activeId !== me || !(e.hp > 0) || !S.enemies.includes(e)) return;
          const was = S.targetId; S.targetId = e.id; X.ts = { weapon: wid, dice };
          // the cantrip's Magic action pays for this attack: it takes none of the turn's attacks and starts no Extra Attack
          const tn = S.combat.active && window.Battle && Battle.turn ? Battle.turn() : null, had = tn ? (tn.attacks || 0) : 0; if (tn) tn.attacks = had + 1;
          try { window.rollAttack(wid); } finally { X.ts = null; if (tn) tn.attacks = had; if (was != null && S.enemies.some(x => x.id === was && x.hp > 0)) S.targetId = was; }
          done();
        }); } },
    // ----- marks and curses -----
    'hunters-mark': { who: 'foes', targets: 1,
      pre(c) { return foeOf(c.targets[0]) ? '' : 'it needs a target'; },
      run(c) { const e = foeOf(c.targets[0]); fxState().mark = e.id; if (window.FX) FX.invalidate();
        c.lines.push(`🎯 **${e.name}** is marked: your weapon hits against it deal extra Force damage. When it drops, the "Move Hunter's Mark" Bonus Action marks another.`); } },
    'hex': { who: 'foes', targets: 1,
      pre(c) { return foeOf(c.targets[0]) ? '' : 'it needs a target'; },
      run(c) { const e = foeOf(c.targets[0]); curse(e);
        c.lines.push(`🔮 **${e.name}** is cursed: each of your attacks that hits it deals +1d6 Necrotic damage. When it drops, the "Move Hex" Bonus Action curses another. *(Its Disadvantage on checks with one ability is applied by hand.)*`); } },
    // ----- on the sheet -----
    'heroism': { who: 'allies', targets: 1, upcastTargets: 1, run(c) {
      const n = Math.max(0, spellMod());
      c.targets.forEach(id => { SP().addEffect(id, { name: 'Heroism', mods: { immune: ['frightened'] }, source: P.activeId, conc: true, rounds: null, temp: n });
        const was = dropCond(id, 'frightened'); c.lines.push(`🦁 ${nameOf(id)} can't be Frightened${was ? ' (no longer Frightened)' : ''} and gains **${n}** Temporary Hit Points at the start of each of its turns.`); }); } },
    // ----- areas and what ends spells -----
    'fly': { who: 'allies', targets: 1, upcastTargets: 1, run(c) { c.targets.forEach(id => { SP().addEffect(id, { name: 'Fly', mods: { flySpeed: 60 }, source: P.activeId, conc: true, rounds: null });
      c.lines.push(`🕊️ ${nameOf(id)} has a **Fly Speed of 60 feet**: its movement uses it. *(Staying above foes that can't reach or fly is played by hand.)*`); }); } },
    'darkness': { who: 'foes', targets: 8, run(c) { zone(c, { icon: '🌑', magic: true, what: 'magical Darkness (15-foot radius)', seen: "Only Blindsight, Truesight or Devil's Sight sees into it" }); } },
    'fog-cloud': { who: 'foes', targets: 8, run(c) { zone(c, { icon: '🌫️', what: 'fog (20-foot radius, bigger with a higher slot)', seen: 'Only Blindsight sees into it' }); } },
    'silence': { who: 'foes', targets: 8, run(c) { zone(c, { icon: '🔇', silence: true, what: 'magical silence (20-foot radius)' }); } },
    'dispel-magic': { who: 'allies', targets: 1, run(c) { dispel(c); } },
    'aid': { who: 'allies', targets: 3, run(c) {
      const n = 5 * Math.max(1, c.slot - 1);
      c.targets.forEach(id => { aidOff(id, true); SP().addEffect(id, { name: 'Aid', mods: {}, source: P.activeId, rounds: 4800 }); aidOn(id, n); c.lines.push(`💗 ${nameOf(id)}: Hit Point maximum and Hit Points **+${n}** for 8 hours.`); }); } }
  };
  // ---------------- helpers of the weapon spells, marks and sheet spells ----------------
  const weaponsOf = id => (isActive(id) ? S.weapons : (dataOf(id) || {}).weapons) || [];
  const plain = w => !/\+[1-3]\b/.test(String(w.name || '')) && !(w.itemId);
  const clubs = () => S.weapons.filter(w => /\b(club|quarterstaff)\b/i.test(String(w.name || '')) && !/greatclub/i.test(w.name) && w.range !== 'ranged' && (typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0));
  const abilityKey = () => ($('spellAbility') && $('spellAbility').value) || '';
  const spellMod = () => { const a = abilityKey(), p = window.FX ? FX.profile() : null; return a && p && p.mods ? (p.mods[a] || 0) : 0; };
  const shDie = () => { const L = charLevel(); return L >= 17 ? '2d6' : L >= 11 ? '1d12' : L >= 5 ? '1d10' : '1d8'; };
  const foeOf = id => S.enemies.find(e => String(e.id) === String(id) && e.hp > 0) || null;
  const fxState = () => (S.fx && typeof S.fx === 'object' ? S.fx : (S.fx = {}));
  // Weapons in hand that reach foe e from here, or after a walk the movement left allows.
  function strikeWeapons(e) {
    const inHand = S.weapons.filter(w => typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0);
    if (!window.Range || !Range.weaponCheck || !S.combat.active) return inHand;
    const left = window.Battle && Battle.moveLeft ? Battle.moveLeft() : 0;
    return inHand.filter(w => { const c = Range.weaponCheck(w, e); return c.ok || (c.need !== Infinity && c.need <= left); });
  }
  // Darkness, Fog Cloud, Silence: an area. The app has no areas in the air, so the caster says who is inside; the creatures
  // inside carry it until Concentration ends (their light picker, or the x on the effect, takes one out that leaves).
  function zone(c, o) {
    const me = P.activeId, foes = c.targets.map(foeOf).filter(Boolean), names = foes.map(e => e.name).join(', ');
    const party = P.members.filter(m => typeof memberUp !== 'function' || memberUp(m)).map(m => m.id);
    const opts = [];
    if (foes.length) opts.push({ label: `Only ${foes.length > 1 ? 'these foes' : names}`, sub: foes.length > 1 ? names : '', value: 'foes' }, { label: `${foes.length > 1 ? 'These foes' : names} and ${nameOf(me)}`, value: 'both' });
    opts.push({ label: `Only ${nameOf(me)}`, value: 'me' });
    if (party.length > 1) opts.push({ label: foes.length ? 'These foes and the whole party' : 'The whole party', value: 'all' });
    c.lines.push(`${o.icon} An area of ${o.what}.${o.seen ? ` ${o.seen}.` : ''}`);
    choose(`${o.icon} ${c.s.name}: who is inside?`, 'Those inside carry it until the spell ends. When one leaves the area, take it out on its card (the light picker, or the ✕ on the Silence effect).', opts).then(v => {
      const cn = S.concentration; if (!cn || cn.spell !== c.s.name || P.activeId !== me) return;
      const fs = v === 'me' ? [] : foes, ms = v === 'foes' ? [] : v === 'all' ? party : [me];
      if (o.silence) {
        fs.forEach(e => { SP().addEffect(e.id, { name: 'Silence', mods: { silenced: true }, source: me, conc: true, rounds: null }); if (!(e.conditions || {}).deafened && setEnemyCondition(e.id, 'deafened', true, me)) { cn.conds.push({ enemyId: e.id, cond: 'deafened' }); } });
        ms.forEach(id => { SP().addEffect(id, { name: 'Silence', mods: { silenced: true, immuneDamage: ['thunder'] }, source: me, conc: true, rounds: null }); if (!condsOf(id).deafened) addCond(id, 'deafened', 'Silence'); });
        logMsg(`🔇 In the silence: ${[...fs.map(e => e.name), ...ms.map(nameOf)].join(', ')}. They are Deafened, take no Thunder damage and can't cast a spell with a Verbal component.`);
      } else if (window.Light) {
        const z = cn.zone = { foes: [], members: [] };
        fs.forEach(e => { z.foes.push([e.id, Light.own(e)]); if (o.magic) e.magicDark = true; Light.set(e.id, 'heavy'); });
        ms.forEach(id => { z.members.push([id, Light.own(id)]); if (o.magic) { const st = P.light || (P.light = { scene: 'bright', who: {} }); (st.magic || (st.magic = {}))[id] = true; } Light.set(id, 'heavy'); });
        logMsg(`${o.icon} Inside the ${o.magic ? 'darkness' : 'fog'}: ${[...fs.map(e => e.name), ...ms.map(nameOf)].join(', ')}. Attack rolls follow from who can see whom, and a spell that needs a target you can see can't pick them.`);
        if (o.magic) darkDispels(fs, ms);
      }
      done();
    });
  }
  // Darkness (SRD 5.2.1): an overlapping area of light from a spell of level 2 or lower is dispelled. The one the app tracks is
  // Faerie Fire's (its outlined creatures shed Dim Light): one of them inside the Darkness ends that Faerie Fire on everyone.
  function darkDispels(fs, ms) {
    const FF = 'Faerie Fire', on = list => (list || []).filter(x => x && x.name === FF);
    const srcs = [...new Set([...fs.flatMap(e => on(e.effects)), ...ms.flatMap(id => on(effects(id)))].map(x => String(x.source)))];
    srcs.forEach(src => {
      const drop = list => (list || []).filter(x => !(x && x.name === FF && String(x.source) === src));
      S.enemies.forEach(e => { if (e.effects) e.effects = drop(e.effects); });
      P.members.forEach(m => { if (m.id === P.activeId) S.effects = drop(S.effects); else if (m.data) m.data.effects = drop(m.data.effects); });
      const cm = memberById(src), cc = cm ? (cm.id === P.activeId ? S.concentration : (cm.data || {}).concentration) : null;
      if (cc && cc.spell === FF) { if (cm.id === P.activeId) S.concentration = null; else cm.data.concentration = null; }
      logMsg(`🌑 The Darkness overlaps the light of ${cm ? whose(nameOf(src), 'your') : 'a foe\'s'} **Faerie Fire** (a level 1 spell): Faerie Fire is dispelled.`);
    });
  }
  function zoneOff(z) {
    if (!z || !window.Light) return;
    (z.foes || []).forEach(([id, prev]) => { const e = S.enemies.find(x => String(x.id) === String(id)); if (!e) return; delete e.magicDark; if (Light.own(e) === 'heavy') Light.set(e.id, prev || ''); });
    (z.members || []).forEach(([id, prev]) => { if (P.light && P.light.magic) delete P.light.magic[id]; if (memberById(id) && Light.own(id) === 'heavy') Light.set(id, prev || ''); });
  }
  // Dispel Magic on a companion or yourself: the spells monsters put on it. A spell of the slot's level or lower ends;
  // a higher one needs a spellcasting ability check against DC 10 + its level.
  function dispel(c) {
    const id = c.targets[0] || P.activeId, conds = condsOf(id), found = [];
    const lvlOf = n => { const d = window.SRDEngine && SRDEngine.findSpell ? SRDEngine.findSpell(n) : null; return d ? d.level || 0 : null; };
    Object.keys(conds).forEach(k => { const x = conds[k], by = x && typeof x === 'object' && x.mon ? x.mon.by : null, lv = by ? lvlOf(by) : null; if (lv !== null && lv !== undefined && by) { let f = found.find(y => y.spell === by); if (!f) found.push(f = { spell: by, level: lv, conds: [], effects: [] }); f.conds.push(k); } });
    effects(id).forEach(e => { if (e.source == null || isMemberId(e.source)) return; const lv = lvlOf(e.name); if (lv === null) return; let f = found.find(y => y.spell === e.name); if (!f) found.push(f = { spell: e.name, level: lv, conds: [], effects: [] }); f.effects.push(e.name); });
    if (!found.length) { c.lines.push(`✨ No spell from a foe that the app tracks is on ${nameOf(id)}. What else it ends (a magical effect in the scene, a foe's own spell) is decided by hand: a spell of level ${c.slot} or lower ends, a higher one on a spellcasting ability check against DC 10 + its level.`); return; }
    found.forEach(f => {
      let ok = f.level <= c.slot, how = `level ${f.level}, ends`;
      if (!ok) { const r = die(20), m = spellMod(), dc = 10 + f.level; ok = r + m >= dc; how = `level ${f.level}: d20(${r}) ${m >= 0 ? '+' : '−'}${Math.abs(m)} = ${r + m} vs DC ${dc}, ${ok ? 'ends' : 'holds'}`; }
      if (ok) { f.conds.forEach(k => dropCond(id, k)); if (f.effects.length) { const list = effects(id); for (let n = list.length - 1; n >= 0; n--) if (f.effects.includes(list[n].name) && list[n].source != null && !isMemberId(list[n].source)) list.splice(n, 1); } }
      c.lines.push(`✨ **${f.spell}** on ${nameOf(id)} (${how})${ok && f.conds.length ? `: no longer ${f.conds.map(cap1).join(', ')}` : ''}.`);
    });
  }
  function curse(e) {
    S.enemies.forEach(x => { if (x.effects) x.effects = x.effects.filter(f => !(f.name === 'Hex' && f.source === P.activeId)); });
    SP().addEffect(e.id, { name: 'Hex', mods: { targetDamageDice: '1d6' }, source: P.activeId, conc: true, rounds: null });
  }
  // Aid: the Hit Point maximum goes up while the effect is on the character and comes back down when it is gone.
  // What was added is kept in the character's feature state (fx.aid), which is saved with the sheet.
  const aidState = id => { if (isActive(id)) return fxState(); const d = dataOf(id); if (!d) return {}; return d.fx && typeof d.fx === 'object' ? d.fx : (d.fx = {}); };
  function shiftMax(id, n) {
    if (isActive(id)) { const mx = $('charMaxHP'), hp = $('charHP'); const max = Math.max(1, (parseInt(mx.value) || 0) + n); mx.value = max; hp.value = Math.max(0, Math.min(max, (parseInt(hp.value) || 0) + (n > 0 && (parseInt(hp.value) || 0) > 0 ? n : 0))); if (typeof hpChanged === 'function') hpChanged(true); return; }
    const d = dataOf(id); if (!d) return; const max = Math.max(1, (parseInt(d.maxHp) || 0) + n), hp = parseInt(d.hp) || 0; d.maxHp = String(max); d.hp = String(Math.max(0, Math.min(max, hp + (n > 0 && hp > 0 ? n : 0))));
  }
  function aidOn(id, n) { aidState(id).aid = n; shiftMax(id, n); }
  function aidOff(id, quiet) { const st = aidState(id), n = parseInt(st.aid) || 0; if (!n) return false; delete st.aid; shiftMax(id, -n); if (!quiet) logMsg(`⌛ Aid ends on ${nameOf(id)}: Hit Point maximum −${n}.`); return true; }
  // Called wherever effects can have ended: a turn starts, a rest, the fight ends, another character comes on screen.
  // ----- back from the dead (Raise Dead, Resurrection, True Resurrection) -----
  // "Coming back from the dead is an ordeal": -4 to D20 Tests, one less after each Long Rest. It is kept as an effect on the
  // character, so attack rolls, saving throws and ability checks show it. Initiative rolls are not reduced.
  const ORDEAL = 'Back from the dead';
  const ordealEff = n => ({ name: ORDEAL, mods: { attackBonusDice: `-${n}`, saveBonusDice: `-${n}`, checkBonusDice: `-${n}` }, ordeal: n, source: 'ordeal', conc: false, rounds: null });
  X.ordeal = id => { const e = effects(id === undefined ? P.activeId : id).find(x => x.name === ORDEAL); return e ? parseInt(e.ordeal) || 0 : 0; };
  function notDead(c) {
    if (S.combat && S.combat.active) return 'it takes 1 hour to cast, so not in a fight';
    const id = c.targets[0], m = memberById(id); if (!m || !memberDead(m)) return `${nameOf(id)} is not dead`;
    return '';
  }
  function revive(c, o) {
    const id = c.targets[0], max = hpOf(id).max, hp = o.full ? Math.max(1, max) : 1, off = o.all ? Object.keys(condsOf(id)) : ['unconscious', 'poisoned'];
    if (isActive(id)) { $('charHP').value = hp; S.deathSaves = { successes: 0, failures: 0 }; off.forEach(k => dropCond(id, k)); if (typeof hpChanged === 'function') hpChanged(true); if (typeof renderDeathSaves === 'function') renderDeathSaves(); }
    else { const d = dataOf(id); d.hp = String(hp); d.deathSaves = { successes: 0, failures: 0 }; off.forEach(k => { if (d.conditions) delete d.conditions[k]; }); }
    if (o.ordeal) SP().addEffect(id, ordealEff(o.ordeal));
    c.lines.push(`🕊️ **${nameOf(id)} returns to life with ${o.full ? 'all their Hit Points' : '1 Hit Point'}.** (It must have been ${o.limit}.)${o.ordeal ? ` Coming back is an ordeal: **-${o.ordeal} to D20 Tests**, one less after each Long Rest.` : ''}`);
  }
  // A Long Rest clears spell effects (js/spellcast.js); the ordeal comes back one smaller.
  wrap('takeLongRest', function (o, a) {
    let n = 0; try { n = X.ordeal(P.activeId); } catch (e) {}
    const res = o.apply(this, a);
    try { if (n > 1) { SP().addEffect(P.activeId, ordealEff(n - 1)); logMsg(`🕊️ ${nameOf(P.activeId)} is still recovering from death: -${n - 1} to D20 Tests.`); saveData(); } else if (n === 1) logMsg(`🕊️ ${nameOf(P.activeId)} has recovered from coming back from the dead.`); } catch (e) { console.error(e); }
    return res;
  });
  X.sweep = () => {
    let any = false;
    P.members.forEach(m => { if ((parseInt(aidState(m.id).aid) || 0) > 0 && !effects(m.id).some(e => e.name === 'Aid')) any = aidOff(m.id) || any; });
    if (any) done();
  };
  X.aidBonus = () => parseInt(fxState().aid) || 0;
  function cure(c, list, greater) {
    const id = c.targets[0] || P.activeId, conds = condsOf(id);
    const have = list.filter(k => conds[k] && (conds[k] === true || conds[k].source !== undefined || typeof conds[k] === 'object'));
    const exh = greater ? (isActive(id) ? parseInt(S.exhaustion) || 0 : parseInt((dataOf(id) || {}).exhaustion) || 0) : 0;
    const opts = have.map(k => ({ label: `End ${cap1(k)}`, value: k })); if (exh > 0) opts.push({ label: 'Remove one Exhaustion level', sub: `now ${exh}`, value: 'exhaustion' });
    if (!opts.length) { c.lines.push(`${nameOf(id)} has ${greater ? 'no Exhaustion and is neither Charmed nor Petrified' : 'none of Blinded, Deafened, Paralyzed or Poisoned'}: nothing for the app to end.${greater ? ' A curse, a lowered ability score or a lowered Hit Point maximum is ended by hand.' : ''}`); return; }
    const me = P.activeId;
    const apply = k => {
      if (k === 'exhaustion') { if (isActive(id) && P.activeId === id) changeExhaustion(-1); else { const d = dataOf(id); if (d) d.exhaustion = Math.max(0, (parseInt(d.exhaustion) || 0) - 1); } logMsg(`✨ ${nameOf(id)} loses one Exhaustion level (${c.s.name}).`); }
      else if (dropCond(id, k)) logMsg(`✨ ${nameOf(id)} is no longer **${cap1(k)}** (${c.s.name}).`);
      done();
    };
    if (opts.length === 1) { const k = opts[0].value; if (k === 'exhaustion') { c.lines.push(`✨ ${nameOf(id)} loses one Exhaustion level.`); setTimeout(() => { if (isActive(id)) changeExhaustion(-1); else { const d = dataOf(id); if (d) d.exhaustion = Math.max(0, (parseInt(d.exhaustion) || 0) - 1); } done(); }, 0); } else { dropCond(id, k); c.lines.push(`✨ ${nameOf(id)} is no longer **${cap1(k)}**.`); } return; }
    choose(`✨ ${c.s.name}: ${nameOf(id)}`, 'It ends one of these.', opts).then(k => { if (P.activeId === me) apply(k); });
  }
  // Misty Step: next to a foe, or away from all of them, without the Opportunity Attacks that walking would provoke.
  function teleport(maxFt) {
    if (!window.Range || !S.combat.active) return;
    const foes = S.enemies.filter(e => e.hp > 0 && !e.fled); if (!foes.length) return;
    const me = P.activeId, d = e => Range.dist(e);
    const opts = foes.filter(e => d(e) > 5).map(e => ({ label: `Toward ${e.name}`, sub: `${d(e)} ft away now, ${Math.max(5, d(e) - maxFt)} ft after`, value: e.id }));
    opts.push({ label: `Away from the foes (${maxFt} ft)`, value: 'away' }, { label: 'Stay here (move the token by hand)', value: 'none' });
    choose('💨 Misty Step: where to?', `Up to ${maxFt} feet, to a space you can see.`, opts).then(v => {
      if (v === 'none' || P.activeId !== me || !S.combat.active) return;
      const t = Battle.turn(), was = t.disengaged, moved = t.move;
      t.disengaged = true;                                   // a teleport provokes nothing
      try {
        if (v === 'away') Range.backOff(maxFt);
        else { const e = S.enemies.find(x => x.id === v); if (e) Range.walk(e, Math.max(5, d(e) - maxFt), 'Misty Step:'); }
      } finally { t.disengaged = was; t.move = moved; }     // and costs no movement
      done();
    });
  }

  X.of = i => (i && i.name && RULES[slugOf(i.name)]) || null;
  X.cast = c => { const r = X.of(c.i); if (!r) return false; r.run(c); return true; };

  // ---------------- hooks ----------------
  X.resist = () => { const out = []; (S.effects || []).forEach(e => [].concat((e.mods && e.mods.resist) || []).forEach(t => out.push(String(t).toLowerCase()))); return out; };
  // A monster's attack hit the character on screen. Returns {miss: true, line} when a duplicate took it.
  // sure: an automatic hit (a Marut's Unerring Slam). No attack roll was made, so Mirror Image has nothing to turn aside.
  X.onHit = (foe, melee, sure) => {
    const mi = sure ? null : (S.effects || []).find(e => e.name === 'Mirror Image' && e.images > 0);
    if (mi) {
      const rolls = []; for (let k = 0; k < mi.images; k++) rolls.push(die(6));
      if (rolls.some(r => r >= 3)) {
        mi.images--; const left = mi.images; if (left <= 0) S.effects = S.effects.filter(e => e !== mi);
        return { miss: true, line: `🪞 **Mirror Image**: d6 [${rolls.join(', ')}]: a duplicate is hit instead and vanishes (${left > 0 ? `${left} left` : 'the spell ends'}).` };
      }
      logMsg(`🪞 Mirror Image: d6 [${rolls.join(', ')}]: no 3 or higher, the attack hits you.`);
    }
    const ag = (S.effects || []).find(e => e.name === 'Armor of Agathys' && e.cold);
    if (ag && melee && foe && foe.hp > 0 && (parseInt($('charTempHP').value) || 0) > 0) logMsg(`❄️ **Armor of Agathys**: ${foe.name} takes ${ag.cold} Cold damage. ${damageEnemyTyped(foe, ag.cold, 'cold', { spell: true, magical: true })}`);
    return null;
  };
  X.afterDamage = () => {
    const ag = (S.effects || []).find(e => e.name === 'Armor of Agathys');
    if (ag && (parseInt($('charTempHP').value) || 0) <= 0) { S.effects = S.effects.filter(e => e !== ag); logMsg('❄️ Armor of Agathys ends: its Temporary Hit Points are gone.'); }
  };
  X.dropToZero = () => {
    const dw = (S.effects || []).find(e => e.deathWard); if (!dw) return 0;
    S.effects = S.effects.filter(e => e !== dw);
    logMsg('🕊️ **Death Ward**: instead of dropping to 0 Hit Points, you drop to 1. The spell ends.');
    return 1;
  };
  // The character on screen attacked or cast a spell: the Invisibility spell on it ends (not Greater Invisibility).
  X.acted = why => {
    const c = S.conditions && S.conditions.invisible; if (!c || c.source !== 'Invisibility') return;
    setCondition('invisible', false, 'manual', null, true);
    logMsg(`👻 ${$('charName').value || 'You'} ${verbFor($('charName').value, why)}: **Invisibility ends** on ${$('charName').value ? 'them' : 'you'}.`);
    if (S.concentration && S.concentration.spell === 'Invisibility' && !P.members.some(m => m.id !== P.activeId && ((m.data.conditions || {}).invisible || {}).source === 'Invisibility')) SP().endConcentration('its target is visible again');
    redraw();
  };
  // A concentration spell ended: take its condition off everyone it was on.
  const CONC_CONDS = { 'Invisibility': 'invisible', 'Greater Invisibility': 'invisible', 'Silence': 'deafened' };
  X.concEnded = (spell, conc) => {
    if (conc && conc.zone) zoneOff(conc.zone);
    if (slugOf(spell) === 'hunters-mark' && S.fx && S.fx.mark != null) { S.fx.mark = null; if (window.FX) FX.invalidate(); }
    const k = CONC_CONDS[spell]; if (!k) return;
    P.members.forEach(m => { const cs = condsOf(m.id); if (cs[k] && cs[k].source === spell) dropCond(m.id, k); });
    redraw();
  };
  // ---------------- weapon attacks ----------------
  // The attack profile of weapon w (engine weaponProfile) with a weapon spell on it. p: the character's profile.
  X.weapon = (wp, w, p) => {
    if (!wp || !w || !p) return wp;
    const fx = S.effects || [], sa = abilityKey();
    const swap = why => { if (!sa || !(p.mods[sa] > p.mods[wp.ability])) return; const d = p.mods[sa] - p.mods[wp.ability]; wp.toHit += d; wp.dmgBonus += d; wp.ability = sa; wp.why.push(`${why}: ${sa.toUpperCase()}`); };
    if (!wp.ranged && fx.some(e => e.name === 'Shillelagh' && e.weapon === w.id)) { swap('Shillelagh'); wp.dmgDice = shDie(); wp.why.push(`Shillelagh ${wp.dmgDice}`); }
    if (X.ts && X.ts.weapon === w.id) swap('True Strike');
    const mw = fx.find(e => e.name === 'Magic Weapon' && e.weapon === w.id);
    if (mw && !wp.magic && !wp.item) { wp.toHit += mw.plus; wp.dmgBonus += mw.plus; wp.magic = mw.plus; wp.why.push(`Magic Weapon +${mw.plus}`); wp.dmgWhy.push(`Magic Weapon +${mw.plus}`); }
    return wp;
  };
  // Extra damage when the character on screen hits foe with an attack roll (a weapon or a spell attack).
  X.hitParts = (foe, crit, wp) => {
    const out = [];
    if (wp && !wp.unarmed && !(window.WildShape && WildShape.formFor && WildShape.formFor(S)) && (S.effects || []).some(e => e.name === 'Divine Favor')) { const r = rollDice('1d4', !!crit); out.push({ amount: r.total, type: 'radiant', text: `${r.text} Radiant (Divine Favor)` }); }      // weapon hits only
    if (X.ts && X.ts.dice) { const r = rollDice(X.ts.dice, !!crit); out.push({ amount: r.total, type: 'radiant', text: `${r.text} Radiant (True Strike)` }); }
    ((foe && foe.effects) || []).filter(e => e.mods && e.mods.targetDamageDice && e.source === P.activeId).forEach(hx => {      // Hex, and a Bestow Curse that needs no Concentration beside it
      const r = rollDice(hx.mods.targetDamageDice, !!crit); out.push({ amount: r.total, type: 'necrotic', text: `${r.text} Necrotic (${hx.name})` }); });
    return out;
  };
  // Bestow Curse's extra damage also comes when a spell without an attack roll damages the cursed foe (js/spellcast.js)
  X.spellParts = foe => {
    const cx = foe && (foe.effects || []).find(e => e.mods && e.mods.spellDamageDice && e.source === P.activeId); if (!cx) return [];
    const r = rollDice(cx.mods.spellDamageDice); return [{ amount: r.total, type: 'necrotic', text: `${r.text} Necrotic (${cx.name})` }];
  };
  // Bonus Action buttons next to the features: Hex moves to a new target once the cursed one has dropped.
  X.extras = t => {
    const out = [];
    if (t && t.hp > 0 && S.concentration && S.concentration.spell === 'Hex' && !S.enemies.some(e => e.hp > 0 && (e.effects || []).some(f => f.name === 'Hex' && f.source === P.activeId)))
      out.push({ id: 'fx:Move Hex', name: 'Move Hex', cost: 'bonus', own: true, icon: '🔮', text: `Curse ${t.name} with your Hex.`, run: () => { curse(t); logMsg(`🔮 Hex moves to **${t.name}**.`); done(); return true; } });
    return out;
  };
  // Silence: no spell with a Verbal component, no Thunder damage.
  X.blocked = i => ((S.effects || []).some(e => e.mods && e.mods.silenced) && /(^|[\s,])V([\s,]|$)/.test(String((i && i.components) || '')) ? 'magical silence (the spell has a Verbal component)' : '');
  X.immuneDmg = () => { const out = []; (S.effects || []).forEach(e => [].concat((e.mods && e.mods.immuneDamage) || []).forEach(t => out.push(String(t).toLowerCase()))); return out; };
  // A creature walked out of a Silence: the x on its effect chip (js/battle.js).
  X.leave = id => {
    const foe = S.enemies.find(e => String(e.id) === String(id));
    if (foe) { foe.effects = (foe.effects || []).filter(x => !(x.mods && x.mods.silenced)); const d = (foe.conditions || {}).deafened; if (d && S.concentration && (S.concentration.conds || []).some(x => String(x.enemyId) === String(foe.id) && x.cond === 'deafened')) { setEnemyCondition(foe.id, 'deafened', false); S.concentration.conds = S.concentration.conds.filter(x => !(String(x.enemyId) === String(foe.id) && x.cond === 'deafened')); } logMsg(`🔇 ${foe.name} is out of the silence.`); }
    else if (memberById(id)) { const list = effects(id); for (let n = list.length - 1; n >= 0; n--) if (list[n].mods && list[n].mods.silenced) list.splice(n, 1); const cs = condsOf(id); if (cs.deafened && cs.deafened.source === 'Silence') dropCond(id, 'deafened'); logMsg(`🔇 ${nameOf(id)} is out of the silence.`); }
    else return;
    done(); if (typeof renderEnemies === 'function') renderEnemies();
  };
  X.immune = c => (S.effects || []).some(e => [].concat((e.mods && e.mods.immune) || []).includes(c));

  X.RULES = RULES; X.teleport = teleport;
  // Heroism at the start of each turn; Aid's Hit Points come off once its effect is gone.
  wrap('startOfPlayerTurn', function (o, a) {
    const res = o.apply(this, a);
    const he = (S.effects || []).find(e => e.name === 'Heroism' && e.temp > 0);
    if (he && (parseInt($('charHP').value) || 0) > 0 && giveTemp(P.activeId, he.temp)) logMsg(`🦁 Heroism: ${$('charName').value || 'You'} ${$('charName').value ? 'has' : 'have'} ${he.temp} Temporary Hit Points.`);
    X.sweep(); return res;
  });
  ['takeLongRest', 'takeShortRest', 'endCombat', 'switchMember'].forEach(n => wrap(n, function (o, a) { const res = o.apply(this, a); try { X.sweep(); } catch (e) { console.error(e); } return res; }));
  // A weapon attack by the character on screen ends the Invisibility spell on it (a refused attack does not).
  if (typeof window.rollAttack === 'function') { const o = window.rollAttack; window.rollAttack = function (...a) {
    const log = $('log'), n0 = log ? log.children.length : 0; const res = o.apply(this, a);
    const added = log ? [...log.children].slice(n0).map(x => x.textContent) : [];
    if (added.length && !added.every(t => /^(🚫|⚠️)/.test(t))) X.acted('attacks');
    return res;
  }; }
})();
