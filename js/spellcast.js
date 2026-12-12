// =====================================================================
// SPELLCASTING for the sheet and the Battle view, driven by the SRD spell
// list (engine/spells.js, SRDEngine.SPELLS). Casting spends the right
// action, the slot, rolls attacks against AC or the targets' saves, heals
// party members, and applies effects such as Bless with Concentration.
//
//   castSpell(id, { targets: [ids], slot, ritual })   replaces magic.js's castSpell (ritual: no slot, 10 minutes)
//   Spells.info(spell)       merged SRD data + what was typed on the sheet
//   Spells.targetKind(info)  'foes' | 'allies' | 'self' | 'none'
//   Spells.maxTargets(info, slot)
//   Spells.preview(spell, targetId)  odds/amounts for the Battle view badges
//
// Effects live on the creature: S.effects (party member, saved with the
// sheet) or e.effects (enemy): [{ name, mods, source, conc, rounds }].
// mods use the engine's names: attackBonusDice, saveBonusDice,
// checkBonusDice, acBonus, attackersAdv, attackersDis, advSaves.
// Concentration: S.concentration = { spell, rounds, conds: [{enemyId, cond}] }.
// =====================================================================
(function () {
  'use strict';
  const SP = window.Spells = {};
  const SPELLS = () => (window.SRDEngine && SRDEngine.SPELLS) || {};
  const slugOf = n => String(n || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const who = () => $('charName').value || 'You';

  // ---------- data ----------
  function info(s) {
    const d = SPELLS()[s.slug || (window.SRDEngine && SRDEngine.spellSlug ? SRDEngine.spellSlug(s.name) : slugOf(s.name))] || {};
    const i = { ...d, name: s.name, level: spellLevelNum(s.level), known: !!d.name };
    if (s.castTime) i.castTime = s.castTime;
    if (!i.castTime || !['action', 'bonus', 'reaction'].includes(i.castTime)) i.castTime = i.castTime && /minute|hour/.test(i.castTime) ? i.castTime : 'action';
    // damage typed on the sheet, for a spell the SRD list doesn't know (a known spell's own data decides: an old save's
    // auto-filled "4d6 Force" for Dimension Door must not hit anyone)
    if (!i.damage && !d.name && s.damage && /\d*d\d+/.test(s.damage)) {
      const m = String(s.damage).match(/^\s*([\dd+\s-]+?)\s*([A-Za-z]+)?\s*$/);
      i.damage = [{ dice: (m ? m[1] : s.damage).replace(/\s+/g, ''), type: (m && m[2]) || '' }];
      if (!i.attack && !i.save && !i.heal) i.typed = true;
    }
    if (s.save && !i.save) i.save = s.save;
    if (s.attack && !i.attack) i.attack = s.attack;
    // Metamagic armed for the next cast (js/metamagic.js)
    const MM = window.Metamagic;
    if (MM) {
      if (MM.on('Quickened Spell') && i.castTime === 'action') i.castTime = 'bonus';
      if (MM.on('Subtle Spell') && i.components) i.components = String(i.components).split(/,\s*(?![^()]*\))/).filter(c => /^M\b/.test(c.trim()) && /\d+\+?\s*GP|consume/i.test(c)).join(', ');   // only a costly or consumed Material stays
      const to = MM.transmuteTo && MM.transmuteTo();
      if (to && i.damage) i.damage = i.damage.map(d => MM.TYPES.includes(String(d.type || '').replace(/^./, c => c.toUpperCase())) ? Object.assign({}, d, { type: to }) : d);
    }
    return i;
  }
  SP.info = info;
  // A casting time of a minute or more is too long for a fight, as for scrolls, item spells and Rituals: why, or '' when it can be cast.
  // Pact of the Chain (2024) casts Find Familiar as a Magic action.
  SP.tooLong = s => {
    if (!S.combat || !S.combat.active) return '';
    const i = info(s); if (['action', 'bonus', 'reaction'].includes(i.castTime)) return '';
    if (i.name === 'Find Familiar' && [].concat((S.choices || {})['Eldritch Invocations'] || []).includes('Pact of the Chain')) return '';
    return `it takes ${i.castTime} to cast, too long in a fight`;
  };
  function targetKind(i) {
    const fx = window.SpellFX && SpellFX.of(i); if (fx) return fx.who;      // spells with rules of their own (js/spellfx.js)
    if (i.heal || i.stabilize) return 'allies';      // stabilize: Spare the Dying
    if (i.effect) return i.effect.who || 'allies';
    if (i.attack || i.save || i.autoHit || (i.damage && i.damage.length)) return 'foes';
    return 'none';
  }
  SP.targetKind = targetKind;
  function maxTargets(i, slot, raw) {
    const up = Math.max(0, (slot || i.level) - i.level) + (!raw && i.level && !i.rays && !i.darts && window.Metamagic && Metamagic.on('Twinned Spell') ? 1 : 0);   // Twinned Spell: one level higher for its targets
    const fx = window.SpellFX && SpellFX.of(i); if (fx) return (fx.targets || 1) + (fx.upcastTargets ? up * fx.upcastTargets : 0);
    if (i.darts) return i.darts + up * ((i.upcast && i.upcast.darts) || 0);
    if (i.rays) return i.rays + up;
    if (i.strikes) return i.strikes;                 // Steel Wind Strike: one attack against each of up to five
    const base = (i.effect && i.effect.targets) || i.targets || (i.area ? 99 : 1);
    return base + ((i.effect && i.effect.upcastTargets) || i.upcastTargets ? up : 0);
  }
  SP.maxTargets = maxTargets;
  const spellAbility = () => (window.MC && MC.castAbility()) || $('spellAbility').value || null;   // a multiclass spell: its class's ability (js/multiclass.js)
  const spellMod = () => spellAbility() ? abilMod(spellAbility()) : 0;
  const attackBonus = () => (SP.scroll ? SP.scroll.atk : profBonus() + spellMod() + (typeof spellAtkBonus === 'function' ? spellAtkBonus() : 0));      // a Spell Scroll brings its own attack bonus (js/scrolls.js)
  function lowestSlot(level) {
    if (!level) return 0;
    for (let i = level; i <= 9; i++) if (S.spellSlots[i] && S.spellSlots[i].max - S.spellSlots[i].used > 0) return i;
    return -1;
  }
  SP.lowestSlot = lowestSlot;
  // Once per Long Rest without a slot (Magic Initiate, species lineage spells, Fey-Touched...): the spell's notes on the sheet say so,
  // or the 🆓 switch on the Spells page (s.free, which wins over the notes).
  // Magic Initiate's free cast is its "Feat: Magic Initiate" card (it already resets on a Long Rest); the others are kept on the spell (s.freeUsed).
  const FREE = /without a (spell )?slot/i;
  const atWill = s => /\bat will\b/i.test(s.notes || '');      // a feature's at-will spell (Drow High Magic's Detect Magic): never a slot, never used up
  // Paladin's Smite and Faithful Steed (2024 PHB): Divine Smite and Find Steed, each once per Long Rest without a slot. The
  // feature's card counts it, so the Divine Smite button (js/features-ui.js) and the spell share the one free use. Not a
  // Spell Scroll of one (js/scrolls.js): the scroll is the cast.
  const CLASS_CARD = { 'Divine Smite': "Paladin's Smite", 'Find Steed': 'Faithful Steed' };
  const classCard = s => (CLASS_CARD[s.name] && s.scroll === undefined && (S.trackers || []).find(t => t.name === CLASS_CARD[s.name] && t.max > 0)) || null;
  // "[card: Minoa's Magic ×2]": this cast takes 2 of the card's uses
  const cardCost = s => parseInt((/\[card: .+ ×(\d+)\]\s*$/.exec(s.notes || '') || [])[1]) || 1;
  // "[one of: Geomantic Invocation]": the spells with this mark share one cast per Long Rest, and no slot casts them
  const shareOf = s => (/\[one of: (.+)\]\s*$/.exec(s.notes || '') || [])[1] || '';
  function freeCard(s) {
    // a feature whose own card counts the casts without a slot (js/features-ui.js grantSpells): "... [card: Changeling]"
    const own = /\[card: (.+?)(?: ×\d+)?\]\s*$/.exec(s.notes || '');
    if (own) return (S.trackers || []).find(t => t.max > 0 && (t.name === own[1] || String(t.name).replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '') === own[1])) || null;
    if (classCard(s)) return classCard(s);
    if (!/Magic Initiate/i.test(s.notes || '')) return null;
    const cards = (S.trackers || []).filter(t => /^Feat:\s*Magic Initiate/i.test(t.name) && t.max > 0), list = (String(s.notes).match(/\((Cleric|Druid|Wizard)\)/) || [])[1];
    return cards.find(t => list && t.name.includes(`(${list})`)) || (cards.length === 1 ? cards[0] : null);
  }
  // Mystic Arcanum (Warlock 11+): its level 6-9 spells, once each per Long Rest without a slot (js/feats.js)
  const isFree = s => !!s && !!spellLevelNum(s.level) && (s.free !== undefined ? !!s.free : FREE.test(s.notes || '') || !!classCard(s) || !!(window.Feats && Feats.arcanum(s)));
  // Divine Intervention (Cleric 10, 2024 PHB): its Magic action casts a Cleric spell of level 5 or lower, not a Reaction spell,
  // with no slot and no Material components. The feature's button sets S.fx.turn.divine (js/features-ui.js); the next such spell
  // this turn is that cast: free here, no action of its own (js/battle.js), and it clears the mark (spendFree).
  const divine = s => { if (!s || !S.fx || !S.fx.turn || !S.fx.turn.divine) return false;
    const lv = spellLevelNum(s.level), d = window.SRDEngine && SRDEngine.findSpell ? SRDEngine.findSpell(s.name) : null;
    return lv >= 1 && lv <= 5 && (!d || d.castTime !== 'reaction') && (!!(d && (d.classes || []).includes('Cleric')) || /\bCleric\b|Domain/i.test(s.notes || '')); };
  SP.divine = divine;
  // A feature whose card casts this spell for free and waives costly Material components (use.noMaterial, js/features-ui.js
  // use.cast): Sanguine Seer's drop of blood. Its free cast, from the card or from the Spells page, needs no material.
  const cardNoMaterial = s => { const c = /\[card: (.+?)(?: ×\d+)?\]\s*$/.exec(s.notes || ''); if (!c || !window.FX || !FX.profile) return false;
    try { return FX.profile().list.some(e => e.name === c[1] && e.def && e.def.use && e.def.use.noMaterial); } catch (e) { return false; } };
  function freeCast(s) {        // the free cast is there now
    if (divine(s)) return true;
    if (!isFree(s)) return false;
    const c = freeCard(s), g = shareOf(s);
    return c ? (parseInt(c.used) || 0) + cardCost(s) <= c.max : atWill(s) || !(g ? S.spells.some(x => x.freeUsed && shareOf(x) === g) : s.freeUsed);
  }
  // The free cast is spent, or (back) given back: js/ready.js spends it when the spell is readied and hands it back for the release.
  function spendFree(s, back) { if (!back && divine(s)) { delete S.fx.turn.divine; return; } const c = freeCard(s); if (c) { c.used = Math.max(0, (parseInt(c.used) || 0) + (back ? -1 : 1) * cardCost(s)); if (typeof renderTrackers === 'function') renderTrackers(); } else if (!atWill(s)) { if (back) delete s.freeUsed; else s.freeUsed = true; } if (typeof renderSpells === 'function') renderSpells(); }
  SP.spendFree = spendFree;
  SP.isFree = isFree; SP.freeCast = freeCast; SP.noSlot = s => !!shareOf(s);   // noSlot: only its free cast, never a slot (the fight screen, Auto and Ready ask)

  // Dice for this casting: cantrips scale with character level, slots above the spell's level add dice.
  function scaleDice(dice, i, slot, first) {
    let out = String(dice);
    if (i.cantripScale && !i.level) {
      const L = charLevel(), tier = 1 + (L >= 5) + (L >= 11) + (L >= 17);
      out = out.replace(/^(\d*)d(\d+)/, (m, n, s) => `${(parseInt(n || '1')) * tier}d${s}`);
    }
    if (first && i.upcast && i.upcast.dice && slot > i.level) {
      const k = slot - i.level, m = String(i.upcast.dice).match(/^(\d*)d(\d+)$/);
      if (m) {
        const base = out.match(/^(\d*)d(\d+)(.*)$/);
        if (base && base[2] === m[2]) out = `${parseInt(base[1] || '1') + k * parseInt(m[1] || '1')}d${m[2]}${base[3]}`;
        else out += `+${k * parseInt(m[1] || '1')}d${m[2]}`;
      } else if (/^\d+$/.test(i.upcast.dice)) out += `+${k * parseInt(i.upcast.dice)}`;
    }
    return out;
  }
  // Toll the Dead: a bigger die against a target that is missing Hit Points (hurtDice), when it is the only target.
  function hurtInfo(i, targets) {
    if (!i.hurtDice || !i.damage || !i.damage.length || !targets || targets.length !== 1) return i;
    const e = enemyById(targets[0]); if (!e || !(parseInt(e.hp) < parseInt(e.maxHp))) return i;
    return { ...i, damage: [{ ...i.damage[0], dice: i.hurtDice }].concat(i.damage.slice(1)) };
  }
  function damageParts(i, slot) {
    return (i.damage || []).map((d, n) => ({ dice: scaleDice(d.dice, i, slot, n === 0) + (d.addMod && spellMod() ? (spellMod() > 0 ? '+' : '') + spellMod() : ''), type: (d.evilType && /\bevil\b/i.test(($('charAlignment') || {}).value || '') ? d.evilType : d.type) || '' }));   // Spirit Guardians: Necrotic for an evil caster
  }
  // Acid Arrow, Vitriolic Sphere: more damage at the end of the target's next turn (data: i.later), rolled then (nextTurn below)
  function addLater(e, i, slot, s) {
    if (!i.later || !e || e.hp <= 0) return '';
    const k = i.later.upcast && i.upcast && slot > i.level ? slot - i.level : 0, m = /^(\d*)d(\d+)$/.exec(String(i.upcast && i.upcast.dice || ''));
    const dice = i.later.dice + (k && m ? `+${k * parseInt(m[1] || '1')}d${m[2]}` : '');
    (e.spellLater = e.spellLater || []).push({ spell: s.name, dice, type: i.later.type });
    return `\n⏳ ${e.name} takes ${dice} ${i.later.type} more at the end of its next turn.`;
  }
  function laterTick(e) {
    const due = e.spellLater; delete e.spellLater; if (!due || !due.length || e.hp <= 0) return;
    due.forEach(x => { if (e.hp <= 0) return; const r = rollDice(x.dice), d = { text: r.text, total: r.total, byType: { [String(x.type).toLowerCase()]: r.total } };
      logMsg(`⏳ **${x.spell}** on ${e.name}: ${r.text} = **${r.total}** ${x.type}\n${hurt(e, r.total, d)}`); });
  }
  // Ice Knife: the target and each creature within 5 feet of it (on the grid map) make the save or take the burst's damage
  function near5(e) {
    if (!(window.BattleMap && BattleMap.on && BattleMap.on() && BattleMap._ && BattleMap._.sizeOf)) return null;
    const tk = BattleMap.state().tokens, sz = k => BattleMap._.sizeOf(k), a = tk['e:' + e.id]; if (!a) return null;
    const gap = (k, b) => Math.max(0, b.x - (a.x + sz('e:' + e.id) - 1), a.x - (b.x + sz(k) - 1), b.y - (a.y + sz('e:' + e.id) - 1), a.y - (b.y + sz(k) - 1));
    const foes = S.enemies.filter(o => o !== e && o.hp > 0 && !o.gone && !o.fled && tk['e:' + o.id] && gap('e:' + o.id, tk['e:' + o.id]) <= 1).map(o => o.id);
    const pcs = P.members.filter(m => tk[String(m.id)] && !(typeof memberDead === 'function' && memberDead(m)) && gap(String(m.id), tk[String(m.id)]) <= 1).map(m => m.id);
    return foes.concat(pcs);
  }
  function burst(e, i, slot, s, dc, lines, later) {
    const b = i.burst, bi = Object.assign({}, i, { damage: [{ dice: b.dice, type: b.type }], upcast: b.upcast ? { dice: b.upcast, per: 1 } : null, save: b.save, saveHalf: false, saveRider: false, condition: null, later: null });
    const d = rollDamage(bi, slot, s, false), near = near5(e);
    lines.push(`❄️ The shard explodes: ${b.save.toUpperCase()} save DC ${dc} or ${d.text} = **${d.total}** ${b.type}${near ? '' : ' (with the grid map on, the creatures within 5 feet of the target save too; otherwise apply it to them with the 🩸 box)'}`);
    [e.id].concat(near || []).forEach(tid => {
      if (isMemberId(tid)) { if (window.Areas) later.push(() => Areas.hitMember(tid, bi, dc, d, s)); return; }
      const o = enemyById(tid); if (!o || o.hp <= 0) return;
      const sv = enemySave(o, b.save, dc, 'damage'); lines.push(sv.line);
      if (!sv.ok) lines.push(`↳ ${hurt(o, d.total, d, true)}`);
    });
  }
  // Prismatic Spray: each target saves once; a d8 per target picks its ray (8: two rays, rerolling 8s)
  function prismatic(i, slot, s, dc, targets, lines, later, conc) {
    const COLORS = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Indigo', 'Violet'];
    const rays = i.prismatic, pick = () => { const r = die(8); return r === 8 ? [die(7), die(7)] : [r]; };
    targets.forEach(tid => {
      const got = pick(), names = got.map(r => `${COLORS[r - 1]} ray (${cap(rays[r - 1])})`);
      const rayInfo = r => { const x = rays[r - 1]; return /^[A-Z]/.test(x) ? Object.assign({}, i, { damage: [{ dice: i.damage[0].dice, type: x }], condition: null }) : Object.assign({}, i, { damage: null, condition: x }); };
      if (isMemberId(tid)) { if (window.Areas) got.forEach(r => { const ri = rayInfo(r), d = ri.damage ? rollDamage(ri, slot, s, false) : null; later.push(() => Areas.hitMember(tid, ri, dc, d, s)); }); lines.push(`🌈 ${nameOf(tid)}: d8 → ${names.join(' and ')}`); return; }
      const e = enemyById(tid); if (!e || e.hp <= 0) return;
      lines.push(`🌈 ${e.name}: d8 → ${names.join(' and ')}`);
      const sv = enemySave(e, i.save, dc, got.some(r => !/^[A-Z]/.test(rays[r - 1])) ? 'effect' : 'damage'); lines.push(sv.line);
      got.forEach(r => {
        const ri = rayInfo(r); if (e.hp <= 0) return;
        if (ri.damage) { const d = rollDamage(ri, slot, s, false), amt = sv.ok ? Math.floor(d.total / 2) : d.total; lines.push(`↳ ${d.text} = ${d.total}${sv.ok ? `, half: **${amt}**` : ''} · ${hurt(e, amt, d, true)}`); }
        else if (!sv.ok && setEnemyCondition(e.id, ri.condition, true, P.activeId)) {
          (e.prism = e.prism || {})[ri.condition === 'restrained' ? 'indigo' : 'violet'] = { dc, by: P.activeId, ok: 0, fail: 0 };   // rolled by prismTick
          lines.push(`↳ ${e.name} has the **${cap(ri.condition)}** condition (${ri.condition === 'restrained' ? 'a CON save at the end of each of its turns: three failures, Petrified; three successes, it ends' : 'a WIS save at the start of your next turn: success ends it, failure sends it to another plane'}).`);
        }
      });
    });
    if (!targets.length) lines.push(`Save DC ${dc} ${i.save.toUpperCase()}: pick targets to roll their saves.`);
  }
  // Prismatic Spray's Indigo ray (CON save at the end of each of its turns: three successes end it, three failures petrify)
  // and Violet ray (WIS save at the start of the caster's next turn: either way the Blinded ends; a failure sends it away)
  function prismTick(e, ray) {
    const x = e.prism && e.prism[ray]; if (!x) return;
    const cond = ray === 'indigo' ? 'restrained' : 'blinded', had = e.conditions && e.conditions[cond] && String(e.conditions[cond].source) === String(x.by);
    if (!had || e.hp <= 0) { delete e.prism[ray]; return; }
    const sv = enemySave(e, ray === 'indigo' ? 'con' : 'wis', x.dc, 'effect');
    if (ray === 'violet') {
      delete e.prism.violet; delete e.conditions.blinded;
      if (sv.ok) { logMsg(`${sv.line}\n🌈 ${e.name} shakes off the Violet ray: no longer Blinded.`); return; }
      logMsg(`${sv.line}\n🌈 The Violet ray sends ${e.name} to another plane of existence: it leaves the fight.`); removeEnemy(e.id); return;
    }
    x[sv.ok ? 'ok' : 'fail']++;
    if (x.ok >= 3) { delete e.prism.indigo; delete e.conditions.restrained; logMsg(`${sv.line}\n🌟 ${e.name} breaks free of the Indigo ray (three successes).`); }
    else if (x.fail >= 3) { delete e.prism.indigo; delete e.conditions.restrained; setEnemyCondition(e.id, 'petrified', true, x.by); logMsg(`${sv.line}\n🗿 ${e.name} fails a third time: it is **Petrified** until freed by an effect like Greater Restoration.`); }
    else logMsg(`${sv.line}\n🌈 ${e.name} is still Restrained by the Indigo ray (${x.ok} success${x.ok === 1 ? '' : 'es'}, ${x.fail} failure${x.fail === 1 ? '' : 's'}).`);
  }
  // a creature dies outright (Power Word Kill): resistances don't matter
  const slay = e => damageEnemy(e, (e.effects || []).some(x => x && x.mods && [].concat(x.mods.resist || []).includes('all')) ? e.hp * 2 : e.hp);
  // A feature's extra damage when one of your spells damages foe e (Celestial Revelation): js/features-ui.js
  const addPart = (d, x) => { d.text += ` + ${x.text}`; d.total += x.amount; const k = String(x.type || 'other').toLowerCase(); d.byType[k] = (d.byType[k] || 0) + x.amount; };   // extra damage onto a rolled one
  const curseParts = e => (e && window.SpellFX && SpellFX.spellParts ? SpellFX.spellParts(e) : []);      // Bestow Curse: a spell without an attack roll damages the cursed foe
  const foeType = e => String(((window.Monsters && Monsters.def ? Monsters.def(e) : null) || {}).type || (e && e.type) || '');
  // Repelling Blast: the invocation, a Warlock spell, and a foe of Large size or smaller
  const repels = (s, e) => [].concat((S.choices || {})['Eldritch Invocations'] || []).includes('Repelling Blast')
    && (((() => { try { return SRDEngine.findSpell(s.name); } catch (x) { return null; } })() || {}).classes || []).includes('Warlock')
    && !/huge|gargantuan/i.test(String(e.sizeNow || ((window.Monsters && Monsters.def ? Monsters.def(e) : null) || {}).size || e.size || ''));
  // Lesser Spell Surge: armed (S.fx.armed) with a use left, and a Magus spell (the Magus pack adds Magus to its list's spells)
  const SURGE = 'Lesser Spell Surge';
  const surgeArmed = s => { if (!((S.fx || {}).armed || {})[SURGE]) return false; const t = (S.trackers || []).find(x => x.name === SURGE); if (!t || !(t.max - t.used > 0)) return false;
    let d = null; try { d = SRDEngine.findSpell(s.name); } catch (x) { d = null; } return ((d || {}).classes || []).includes('Magus'); };
  const sculpts = (s, i) => { let p = null; try { p = window.FX && FX.profile ? FX.profile() : null; } catch (x) { p = null; }
    if (!p || !(p.list || []).some(x => x.name === 'Sculpt Spells')) return false;
    let d = null; try { d = SRDEngine.findSpell(s.name); } catch (x) { d = null; }
    return /evocation/i.test(String(i.school || (d || {}).school || '')); };
  const riderParts = (e, crit, save) => (e && window.FX && FX.spellRiderParts ? FX.spellRiderParts(e, { crit, save }) : []);
  // Empowered Spell: the dice are rolled one by one, and up to emp.empower of the lowest ones under the die's average are rolled again
  function empowered(expr, crit, emp) {
    const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(String(expr).replace(/\s+/g, '')); if (!m) return rollDice(expr, crit);
    const n = (+m[1]) * (crit ? 2 : 1), sides = +m[2], flat = +(m[3] || 0), avg = (sides + 1) / 2;
    const dice = Array.from({ length: n }, () => die(sides)), again = [];
    dice.map((v, k) => [v, k]).sort((a, b) => a[0] - b[0]).forEach(([v, k]) => { if (emp.empower > 0 && v < avg) { emp.empower--; const nv = die(sides); again.push(`${v}→${nv}`); dice[k] = nv; } });
    const total = dice.reduce((a, b) => a + b, 0) + flat;
    return { total, text: `${n}d${sides}[${dice.join(',')}]${flat ? (flat > 0 ? ' +' + flat : ' ' + flat) : ''}${again.length ? ` (Empowered: ${again.join(', ')})` : ''}` };
  }
  function rollDamage(i, slot, s, crit) {
    let total = 0; const text = [], byType = {};
    const emp = window.Metamagic && Metamagic.empower ? Metamagic.empower() : null;
    const oc = window.Feats && Feats.overchannel ? Feats.overchannel(i, slot) : false;      // Overchannel: the most the dice can give (js/feats.js)
    damageParts(i, slot).forEach(p => { let r = oc ? Feats.maxRoll(p.dice, crit) : emp && emp.empower > 0 ? empowered(p.dice, crit, emp) : rollDice(p.dice, crit); if (!oc && window.Feats && Feats.adeptOnes) r = Feats.adeptOnes(p.type, r);   /* Elemental Adept: 1s count as 2s */ total += r.total; text.push(`${r.text}${p.type ? ' ' + p.type : ''}`); const k = String(p.type || '').toLowerCase(); byType[k] = (byType[k] || 0) + r.total; });
    const xb = window.FX && FX.spellDamageBonus ? FX.spellDamageBonus(s, slot) : null;   // Agonizing Blast, Potent Spellcasting...
    if (xb && xb.amount && !xb.heal) { total += xb.amount; text.push(`+${xb.amount} (${xb.why})`); const k0 = Object.keys(byType)[0]; if (k0) byType[k0] += xb.amount; }   // the bonus is the spell's damage (its first type)
    const ao = total > 0 && window.Feats && Feats.overload ? Feats.overload(i) : 0;      // Arcane Overload, armed: + Proficiency Bonus to this roll (js/feats.js)
    if (ao) { total += ao; text.push(`+${ao} (Arcane Overload)`); const k0 = Object.keys(byType)[0]; if (k0) byType[k0] += ao; }
    return { total: Math.max(0, total), text: text.join(' + '), byType };
  }
  // Damage to a foe, after its type meets the foe's Immunities, Resistances and Vulnerabilities and the situation (underwater:
  // Resistance to Fire), js/situations.js. A spell is magical. took: say how much it took ("(took 7)"), as the save line always has.
  function hurt(e, amt, d, took) {
    const fd = window.Situations && d ? Situations.foeDamage(e, amt, d.byType, { spell: true, magical: true }) : { amount: amt, note: '' };
    return `${fd.note ? `*${fd.note}* ` : ''}${damageEnemy(e, fd.amount)}${took ? ` (took ${fd.amount})` : ''}`;
  }
  function rollHeal(i, slot, s, targetId) {
    const dice = scaleDice(i.heal.dice, { ...i, upcast: i.upcast }, slot, true);
    const r = /d/.test(dice) ? rollDice(dice) : { total: parseInt(dice) || 0, text: dice };
    let total = r.total, text = r.text;
    if (/d/.test(dice) && effectsOf(targetId).some(x => x.mods && x.mods.maxHeal)) { total = range(dice).max; text = `${dice} at its maximum (Beacon of Hope)`; }     // the most the dice can give
    if (i.heal.addMod && spellMod()) { total += spellMod(); text += ` ${fmtMod(spellMod())}`; }
    let xb = window.FX && FX.healBonus ? FX.healBonus(s, slot, targetId, { dice, rolled: r.total }) : null;   // Disciple of Life...
    if (!xb && window.FX && FX.spellDamageBonus) { const h = FX.spellDamageBonus(s, slot); if (h && h.heal) xb = h; }
    if (xb && xb.amount) { total += xb.amount; text += ` +${xb.amount} (${xb.why})`; }
    return { total: Math.max(0, total), text };
  }
  // Min–max of a dice expression.
  function range(expr) {
    let min = 0, max = 0;
    String(expr || '').replace(/([+-]?)\s*(\d*)d(\d+)|([+-])\s*(\d+)(?!\s*d)/g, (m, sg, n, s, sign, k) => {
      if (s) { const c = parseInt(n || '1') * (sg === '-' ? -1 : 1); min += c; max += c * parseInt(s); }
      else if (k) { const v = parseInt(k) * (sign === '-' ? -1 : 1); min += v; max += v; }
      return m;
    });
    return { min: Math.max(0, min), max: Math.max(0, max) };
  }
  SP.range = range;

  // ---------- creatures ----------
  function enemyById(id) { return S.enemies.find(e => String(e.id) === String(id)) || null; }
  // Cover adds to a Dexterity save against your spell: +2 Half, +5 Three-Quarters (js/terrain.js).
  const coverSave = (e, abil, from = P.activeId) => (abil === 'dex' && window.Terrain ? Terrain.saveBonus(from, e) : 0);
  function enemySaveBonus(e, abil) { return baseSaveBonus(e, abil) + coverSave(e, abil); }
  function baseSaveBonus(e, abil) {
    if (e.saveBonuses && e.saveBonuses[abil] !== undefined) return e.saveBonuses[abil];
    try { if (e.monster && SRDEngine.creatureFromMonster) { const c = SRDEngine.creatureFromMonster(e.monster); if (c && c.saveBonuses) { e.saveBonuses = c.saveBonuses; return c.saveBonuses[abil] || 0; } } } catch (x) {}
    return 0;
  }
  SP.enemySaveBonus = enemySaveBonus;
  function effectsOf(id) {
    if (isMemberId(id)) { if (id === P.activeId) return S.effects || (S.effects = []); const m = memberById(id); if (!m) return []; return m.data.effects || (m.data.effects = []); }
    const e = enemyById(id); if (!e) return []; return e.effects || (e.effects = []);
  }
  SP.effectsOf = effectsOf;
  SP.addEffect = (id, eff) => addEffect(id, eff);
  function addEffect(id, eff) {
    const list = effectsOf(id);
    const i = list.findIndex(x => x.name === eff.name); if (i >= 0) list.splice(i, 1);
    list.push(eff);
  }
  function healMember(id, n) {
    if (id === P.activeId) return healHP(n);
    const m = memberById(id); if (!m) return 0;
    const d = m.data, hp = parseInt(d.hp) || 0, max = parseInt(d.maxHp) || 0, next = Math.min(max, hp + n);
    d.hp = String(next);
    if (next > 0 && d.conditions && d.conditions.unconscious && d.conditions.unconscious.source === '0 HP') { delete d.conditions.unconscious; d.deathSaves = { successes: 0, failures: 0 }; }
    saveData(); if (typeof renderRoster === 'function') renderRoster();
    return next - hp;
  }
  const nameOf = id => isMemberId(id) ? (memberById(id) ? memberName(memberById(id)) : '?') : (enemyById(id) || {}).name || '?';

  // Probability that an enemy fails a save against your DC.
  // What gives a foe Advantage or Disadvantage on a save, for the roll (enemySave) and the odds shown before it (failChance).
  // (its Dodge, js/combat.js foeDodge, gives nothing while it is Incapacitated or at Speed 0)
  function saveEdge(e, abil, spell) {
    const fxOf = k => (e.effects || []).filter(x => [].concat((x.mods && x.mods[k]) || []).includes(abil) && !(x.dodge && foeDodgeLost(e))).map(x => x.name);
    return { adv: [spell && window.Monsters && Monsters.magicResistance && Monsters.magicResistance(e) && 'Magic Resistance', ...fxOf('advSaves'), ...(window.Monsters && Monsters.saveAdv ? Monsters.saveAdv(e) : [])].filter(Boolean),
      dis: [abil === 'dex' && isOn((e.conditions || {}).restrained) && 'Restrained', ...fxOf('disSaves')].filter(Boolean) };
  }
  // Probability that an enemy fails a save against your DC (or dc; spell false: not a spell, so no Magic Resistance).
  // shortcut: Heightened Spell's Disadvantage is not counted (reading it spends it, js/metamagic.js); add a peek if the preview should show it.
  function failChance(e, abil, dc = spellDC(), spell = true) {
    const r = enemyRestrictions(e);
    if ((r.autoFailSaves || []).includes(abil)) return { p: 1, why: 'fails automatically' };
    const sb = enemySaveBonus(e, abil), ed = saveEdge(e, abil, spell);
    let p = Math.min(1, Math.max(0, (dc - 1 - sb) / 20)), why;
    if (ed.adv.length && !ed.dis.length) { p = p * p; why = `Advantage: ${ed.adv.join(', ')}`; }                // fails only when both dice fail
    else if (ed.dis.length && !ed.adv.length) { p = 1 - (1 - p) * (1 - p); why = `Disadvantage: ${ed.dis.join(', ')}`; }
    const effs = e.effects || [];
    if (effs.some(x => x.mods && x.mods.saveBonusDice && String(x.mods.saveBonusDice).startsWith('-'))) p = Math.min(1, p + 0.125);
    return { p, sb, dc, why };
  }
  SP.failChance = failChance;

  // ---------- preview for the Battle view ----------
  SP.preview = (s, targetId) => {
    let i = info(s); const slot = i.level ? Math.max(i.level, lowestSlot(i.level)) : 0;
    { const fx = window.SpellFX && SpellFX.of(i); if (fx && !(fx.odds && !isMemberId(targetId))) return null; }      // a rule of its own: nothing to roll here (js/spellfx.js), but odds: its save's odds are shown (Bestow Curse)
    if (isMemberId(targetId)) {
      if (i.heal) { const dice = scaleDice(i.heal.dice, i, slot, true) + (i.heal.addMod && spellMod() ? fmtMod(spellMod()) : ''); const r = range(dice); return { kind: 'heal', text: `+${dice}`, min: r.min, max: r.max }; }
      if (i.effect) return { kind: 'effect', text: effectText(i.effect) };
      return null;
    }
    const e = enemyById(targetId); if (!e) return null;
    i = hurtInfo(i, [targetId]);
    const parts = damageParts(i, slot), dmgText = parts.map(p => `${p.dice}${p.type ? ' ' + p.type : ''}`).join(' + ');
    const r = range(parts.map(p => p.dice).join('+'));
    if (i.attack) return { kind: 'attack', toHit: attackBonus(), ranged: i.attack === 'ranged', dmg: dmgText, min: r.min, max: r.max };
    if (i.save) { const f = failChance(e, i.save); return { kind: 'save', save: i.save, sb: f.sb, dc: spellDC(), fail: f.p, why: f.why, dmg: i.prismatic ? `${parts[0].dice} or a condition (a d8 ray)` : dmgText, min: r.min, max: r.max, half: !!i.saveHalf, condition: i.condition }; }
    if (i.effect) return { kind: 'effect', text: effectText(i.effect) };
    if (i.killAt && parseInt(e.hp) <= i.killAt) return { kind: 'auto', dmg: `dies (${i.killAt} HP or fewer)` };   // Power Word Kill
    if (parts.length) return { kind: 'auto', dmg: dmgText, min: r.min, max: r.max };
    return null;
  };
  function effectText(ef) {
    const m = ef.mods || {}, out = [];
    if (m.attackBonusDice) out.push(`${String(m.attackBonusDice).startsWith('-') ? '−' : '+'}${String(m.attackBonusDice).replace('-', '')} attacks`);
    if (m.saveBonusDice) out.push(`${String(m.saveBonusDice).startsWith('-') ? '−' : '+'}${String(m.saveBonusDice).replace('-', '')} saves`);
    if (m.checkBonusDice) out.push(`${String(m.checkBonusDice).startsWith('-') ? '−' : '+'}${String(m.checkBonusDice).replace('-', '')} checks`);
    if (m.acBonus) out.push(`${m.acBonus < 0 ? '−' : '+'}${Math.abs(m.acBonus)} AC`);      // Slow on a party member: −2
    if (m.acBase) out.push(`AC ${m.acBase} + DEX while wearing no armor`);
    if (m.acMin) out.push(`AC ${m.acMin} when it would be lower`);
    if (m.speedBonus) out.push(`+${m.speedBonus} ft Speed`);
    if (m.flySpeed) out.push(`Fly Speed ${m.flySpeed} ft`);
    if (m.silenced) out.push('Deafened, no Thunder damage, no spell with a Verbal component');
    if (m.resist) out.push(`Resistance: ${[].concat(m.resist).join(', ')}`);
    if (m.attackersAdv) out.push('attacks against it have Advantage');
    if (m.attackersDis) out.push('attacks against it have Disadvantage');
    if (m.advSaves) out.push(m.advSaves.length >= 6 ? 'Advantage on saving throws' : `Advantage on ${[].concat(m.advSaves).map(a => a.toUpperCase()).join(', ')} saves`);
    if (m.targetDamageDice) out.push(`+${m.targetDamageDice} damage from you`);
    return out.join(', ') || 'effect';
  }
  SP.effectText = effectText;

  // ---------- concentration ----------
  function endConcentration(reason) {
    const c = S.concentration; if (!c) return;
    const me = P.activeId;
    P.members.forEach(m => { const list = m.id === me ? (S.effects || []) : (m.data.effects || []); const keep = list.filter(x => !(x.source === me && x.conc)); if (m.id === me) S.effects = keep; else m.data.effects = keep; });
    S.enemies.forEach(e => { if (e.effects) e.effects = e.effects.filter(x => !(x.source === me && x.conc)); });
    (c.conds || []).forEach(({ enemyId, cond }) => { const e = enemyById(enemyId); if (e && e.conditions && e.conditions[cond] && String(e.conditions[cond].source) === String(me)) delete e.conditions[cond]; });
    S.concentration = null;
    logMsg(`🧠 ${whose(who(), 'Your')} **${c.spell}** ends${reason ? ` (${reason})` : ''}.`);      // before what follows from it (a flyer's fall, js/terrain.js)
    if (window.SpellFX) SpellFX.concEnded(c.spell, c);            // Invisibility comes off its targets
    saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay();
  }
  SP.endConcentration = endConcentration;

  // After the character on screen takes damage: Concentration save (DC 10 or half the damage, up to 30).
  function concentrationCheck(amount) {
    if (!S.concentration || amount <= 0) return;
    const hp = parseInt($('charHP').value) || 0;
    if (hp <= 0) { endConcentration('dropped to 0 HP'); return; }
    const dc = Math.min(30, Math.max(10, Math.floor(amount / 2)));
    // Tasha's Spellcaster sidekick at level 20: taking damage can't break its Concentration
    try { if (window.FX && FX.profile && FX.profile().has('Focused Casting') && CLASSES[$('charClass').value] && CLASSES[$('charClass').value].sidekick) { logMsg(`🧠 **Focused Casting**: damage can't break ${whose(who(), 'your')} Concentration on ${S.concentration.spell}.`); return; } } catch (e) { /* no profile */ }
    // Hunter's Relentless Hunter (Ranger 13): damage can't break Concentration on Hunter's Mark (as engine/features.js onD20Engine)
    try { if (/hunter.s mark/i.test(S.concentration.spell || '') && window.FX && FX.profile && FX.profile().has('Relentless Hunter')) { logMsg(`🧠 **Relentless Hunter**: damage can't break ${whose(who(), 'your')} Concentration on ${S.concentration.spell}.`); return; } } catch (e) { /* no profile */ }
    // War Caster, Eldritch Mind: Advantage on Concentration saves. pcSaveRoll adds the CON-save Advantage, the species trait,
    // Bless/Bane, Exhaustion and the rerolls (Halfling Luck, Indomitable, Heroic Inspiration, Lucky...).
    const reasons = advSources('save_vs_concentration');
    if (S.concentration.extended) reasons.push('Extended Spell');
    const v = pcSaveRoll('con', dc, { reasons });
    logMsg(`🧠 **Concentration save** (${S.concentration.spell}): ${v.math}: ${v.ok ? 'kept' : '**lost**'}${v.notes.length ? `\n*${v.notes.join('; ')}*` : ''}`);
    if (!v.ok) endConcentration('failed save');
  }
  SP.concentrationCheck = concentrationCheck;
  // Concentration also ends when you have the Incapacitated condition (Paralyzed, Stunned, Unconscious and Petrified include it).
  const INCAP = ['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified'];
  function incapCheck() {
    const k = S.concentration && INCAP.find(n => isOn((S.conditions || {})[n])); if (!k) return;
    endConcentration((parseInt($('charHP').value) || 0) <= 0 ? 'dropped to 0 HP' : `${cap(k)}`);
  }
  SP.incapCheck = incapCheck;

  // How long Concentration can last, in rounds: "up to 1 minute" 10, "up to 10 minutes" 100, "up to 1 hour" 600.
  function durationRounds(d) {
    const m = /(\d+)\s*(round|minute|hour)/i.exec(String(d || '')); if (!m) return 10;
    return Math.max(1, +m[1] * (/round/i.test(m[2]) ? 1 : /minute/i.test(m[2]) ? 10 : 600));
  }
  // ---------- casting ----------
  function castSpell(id, opts = {}) {
    const s = S.spells.find(x => x.id === id); if (!s) return false;
    let i = info(s);
    if (!i.level && i.damage && window.Feats && Feats.has('Potent Cantrip')) i = Object.assign({}, i, { saveHalf: true, missHalf: true });     // half damage on a miss or a saved cantrip
    const cost = opts.repeat && S.concentration && S.concentration.spell === s.name ? (i.repeat || 'bonus') : ['action', 'bonus', 'reaction'].includes(i.castTime) ? i.castTime : 'action';
    const why = blockReason(pcRestrictions(), [cost]);
    if (why) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${why}.`); return false; }
    // Shield's casting time is a Reaction "when you are hit by an attack roll or targeted by Magic Missile": in a fight it is
    // cast from that moment only (js/reactions.js Reactions.onHit and onMissile set SP.reacting), never by itself on your own turn
    if (S.combat && S.combat.active && /^shield$/i.test(String(s.name).trim()) && !SP.reacting) { logMsg(`🚫 ${who()} can't cast Shield now: it is a Reaction for when an attack hits you. The app offers it then (its chip on the card says use, ask or keep).`); return false; }
    { const no = opts.repeat || opts.ritual ? '' : SP.tooLong(s);      /* a Ritual has its own refusal below */ if (no) { logMsg(`🚫 ${who()} can't cast ${s.name} now: ${no}.`); return false; } }
    let slot = 0, free = false, surged = false;
    const repeat = !!(opts.repeat && S.concentration && S.concentration.spell === s.name);   // Spiritual Weapon's later attacks
    // A Ritual (SRD 5.2.1 "Rituals"): a level 1+ spell with the Ritual tag, cast 10 minutes slower with no slot (so not upcast); not in a fight
    const ritual = !!opts.ritual && !repeat;
    if (ritual) {
      const no = !i.ritual || !i.level ? `${s.name} has no Ritual tag` : S.combat && S.combat.active ? 'a Ritual takes over 10 minutes, too long in a fight' : '';
      if (no) { logMsg(`🚫 ${who()} can't cast ${s.name} as a Ritual: ${no}.`); return false; }
      slot = i.level;
    }
    if (repeat) slot = S.concentration.slot || i.level;
    else if (i.level && !ritual) {
      // the free cast goes first; a chosen slot, or releasing a spell readied with a slot (already counted, js/ready.js), uses the slot
      free = !(opts.slot > 0) && !(window.Ready && Ready.releasing === id && !(Ready.state() || {}).free) && freeCast(s);
      if (!free && shareOf(s) && !(window.Ready && Ready.releasing === id)) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${shareOf(s)} ${freeCast(s) ? 'casts it without a spell slot only' : 'gives one cast per Long Rest, and it is used'}.`); return false; }
      slot = free ? i.level : opts.slot && S.spellSlots[opts.slot] && S.spellSlots[opts.slot].max - S.spellSlots[opts.slot].used > 0 && opts.slot >= i.level ? opts.slot : lowestSlot(i.level);
      // Lesser Spell Surge (Magus 7), armed with its button: a Magus spell at the highest slot level the caster has, no slot spent
      if (!free && !SP.scroll && surgeArmed(s)) { const hi = [9, 8, 7, 6, 5, 4, 3, 2, 1].find(l => S.spellSlots[l] && S.spellSlots[l].max > 0) || 0; if (hi >= i.level) { slot = hi; surged = true; } }
      if (slot < 0) { logMsg(`⚠️ **No spell slot** of level ${i.level} or higher left for ${s.name}.`); return false; }
    }
    if (i.concUpTo && slot > i.concUpTo) i = Object.assign({}, i, { concentration: false });      // Bestow Curse: a level 5+ slot needs no Concentration
    const kind = targetKind(i);
    let targets = (opts.targets || []).filter(Boolean);
    if (!targets.length) {
      if (kind === 'foes') { const t = currentTarget(); if (t) targets = [t.id]; }
      else if (kind === 'allies' || kind === 'self') targets = [P.activeId];
    }
    if (kind === 'self') targets = [P.activeId];
    targets = targets.slice(0, maxTargets(i, slot));
    // a companion out of the spell's reach or behind a wall on the grid map (js/range.js): nothing is spent
    if (kind === 'allies' && !repeat && window.Range && Range.allyWhy) { for (const tid of targets) { const no = Range.allyWhy(s, tid); if (no) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${no}.`); return false; } } }
    { const no = window.WildShape && !repeat ? WildShape.blocked(s) : ''; if (no) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${no}.`); return false; } }      // Wild Shape
    { const no = window.SpellFX && !repeat ? SpellFX.blocked(i) : ''; if (no) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${no}.`); return false; } }      // Silence
    const fx0 = window.SpellFX && !repeat ? SpellFX.of(i) : null;     // some need something first (a weapon, a target): nothing is spent
    if (fx0 && fx0.pre) { const no = fx0.pre({ s, i, slot, targets }); if (no) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${no}.`); return false; } }
    const mat = window.Components && !repeat && !SP.scroll && !(free && (divine(s) || cardNoMaterial(s))) ? Components.check(Object.assign({ name: s.name }, i), targets) : null;      // a costly material the spell consumes (js/components.js)
    if (mat && mat.no) { logMsg(`🚫 ${who()} can't cast ${s.name}: ${mat.no}.`); return false; }
    // a foe's Counterspell (js/monsters.js): the action is wasted, the slot (or free use) and a consumed material are not
    if (!repeat && !ritual && !SP.scroll && window.Monsters && Monsters.counterHero) { const cs = Monsters.counterHero(s.name, i.level || 0); if (cs) { logMsg(cs); SP.countered = true; Promise.resolve().then(() => { SP.countered = false; }); return false; } }
    if (!repeat) SP.castCount = (SP.castCount || 0) + 1;      // from here on the spell is really cast (js/scrolls.js counts on it)
    if (free) spendFree(s);
    else if (surged) { const t = S.trackers.find(x => x.name === SURGE); if (t) t.used = Math.min(t.max, t.used + 1); delete S.fx.armed[SURGE]; }
    else if (slot > 0 && !repeat && !ritual) { S.spellSlots[slot].used++; if (typeof renderSpellSlots === 'function') renderSpellSlots(); }
    // Slow (SRD 5.2.1): a slowed caster's spell with a Somatic component fails 25 percent of the time (Subtle Spell drops the S:
    // info). It was cast: the slot (scroll, item charge) and the action are spent, a consumed material is not; nothing else happens.
    let slowLine = '';
    if (!repeat && !ritual && (S.effects || []).some(x => x.mods && x.mods.slowed) && /(^|[\s,])S([\s,]|$)/.test(String(i.components || ''))) {
      const r = die(100);
      if (r <= 25) {
        if (window.SpellFX) SpellFX.acted('casts a spell');
        logMsg(`✨ **${who()} ${verbFor(who(), 'casts')} ${s.name}**${slot && !free && !SP.scroll ? ` (level ${slot} slot; ${S.spellSlots[slot].max - S.spellSlots[slot].used} left)` : ''}\n🐌 Slowed: d100 = ${r} (25 or lower): the gestures are too slow and **the spell fails**.`);
        saveData(); if (typeof renderPlay === 'function') renderPlay();
        return true;
      }
      slowLine = `🐌 Slowed: d100 = ${r}, the gestures are quick enough (a 25 or lower fails).`;
    }
    if (ritual) { const ct = String(i.castTimeText || i.castTime || ''), base = /(\d+)\s*(minute|hour)/i.exec(ct); passTime(10 + (base ? +base[1] * (/hour/i.test(base[2]) ? 60 : 1) : 0), `the Ritual of ${s.name}`); }
    if (i.concentration && S.concentration && !repeat) endConcentration(`casting ${s.name}`);

    const rc = i.repeat || 'bonus';
    const lines = repeat ? [`✨ **${whose(who(), 'Your')} ${s.name}** attacks again · ${rc === 'bonus' ? 'Bonus Action' : 'Action'}`] : [`✨ **${who()} ${verbFor(who(), 'casts')} ${s.name}**${SP.scroll ? ` (from ${SP.scroll.from || 'a scroll'}${slot ? ', level ' + slot : ', cantrip'})` : free ? ' (free: once per Long Rest, no slot)' : surged ? ` (Lesser Spell Surge: level ${slot}, no slot spent)` : ritual ? ' (as a Ritual: 10 minutes longer, no slot)' : slot ? ` (level ${slot} slot${slot > i.level ? ', upcast' : ''}; ${S.spellSlots[slot].max - S.spellSlots[slot].used} left)` : i.level ? '' : ' (cantrip)'}${cost !== 'action' ? ` · ${cost === 'bonus' ? 'Bonus Action' : 'Reaction'}` : ''}`];
    if (slowLine) lines.push(slowLine);
    if (mat && mat.pay) lines.push(mat.pay());
    const conc = i.concentration && !repeat ? { spell: s.name, rounds: (i.effect && i.effect.turns) || durationRounds(i.duration), conds: [], slot } : null;
    if (conc && SP.scroll) conc.dc = SP.scroll.dc;      // from a scroll or an item: its save DC, for the spell's later buttons (Arcane Hand)
    const fx = window.SpellFX && !repeat ? SpellFX.of(i) : null;
    if (window.SpellFX && !repeat && !i.attack) SpellFX.acted('casts a spell');     // the Invisibility spell ends on its caster (a spell attack: after its roll, below)
    const dc = spellDC();
    const later = [];                 // party members caught in the area roll after the cast is written (js/areas.js)

    if (fx) {
      SpellFX.cast({ s, i, slot, targets, lines, conc, later });     // later: a party member picked as a target rolls after the cast is written (js/spellrules.js)
    } else if (i.stabilize) {
      // Spare the Dying: a party member at 0 HP who isn't dead becomes Stable (no more death saves until it takes damage)
      targets.filter(isMemberId).forEach(tid => {
        const act = tid === P.activeId, m = memberById(tid), d = act ? S : m && m.data; if (!d) return;
        const hp = act ? parseInt($('charHP').value) || 0 : parseInt(d.hp) || 0, ds = d.deathSaves || {};
        if (hp > 0) { lines.push(`↳ ${nameOf(tid)} isn't at 0 HP: nothing to stabilize.`); return; }
        if ((ds.failures || 0) >= 3) { lines.push(`↳ ${nameOf(tid)} is dead: Spare the Dying can't help.`); return; }
        d.deathSaves = { successes: 3, failures: 0 };
        lines.push(`🛌 ${nameOf(tid)} ${verbFor(nameOf(tid), 'is')} **Stable** at 0 HP: no more death saves unless ${act && nameOf(tid) === 'You' ? 'you take' : 'they take'} damage.`);
        if (act && typeof renderDeathSaves === 'function') renderDeathSaves(); else if (typeof renderRoster === 'function') renderRoster();
      });
      if (!targets.some(isMemberId)) lines.push('Pick a companion at 0 HP.');
    } else if (i.heal) {
      targets.forEach(tid => { const h = rollHeal(i, slot, s, tid); const got = healMember(tid, h.total); lines.push(`💚 ${nameOf(tid)} regains **${got}** HP (${h.text} = ${h.total}).`); });
    } else if (i.effect) {
      const ef = i.effect;
      targets.forEach(tid => {
        if (kind === 'foes' && isMemberId(tid) && i.save && window.Areas) { later.push(() => Areas.effectMember(tid, i, dc, s)); return; }   // a party member in the area (js/areas.js)
        if (!isMemberId(tid) && i.save) {
          const e = enemyById(tid); if (!e) return;
          const sv = enemySave(e, i.save, dc); lines.push(sv.line); if (sv.ok) return;
        }
        addEffect(tid, { name: s.name, mods: ef.mods || {}, source: P.activeId, conc: !!i.concentration, rounds: i.concentration ? null : (ef.turns || 1) });
        lines.push(`🌟 ${nameOf(tid)}: ${s.name} (${effectText(ef)}).`);
      });
    } else if (i.attack) {
      const reasons = advSources('attack_spell');
      const count = i.strikes ? Math.min(i.strikes, Math.max(1, targets.length)) : i.rays ? Math.max(i.rays + (slot - i.level), 1) : i.cantripBeams ? 1 + (charLevel() >= 5) + (charLevel() >= 11) + (charLevel() >= 17) : i.upcastTargets ? Math.max(1, targets.length) : 1;      // upcastTargets (Grave Grasp): one attack at each picked target
      const list = targets.length ? targets : [null];
      for (let n = 0; n < count; n++) {
        let tid = list[n % list.length], e = tid ? enemyById(tid) : null;
        if (e && e.hp <= 0 && (i.rays || i.cantripBeams)) {     // a ray or beam whose foe is already down goes to another picked foe, else the current target
          const why = id => { try { return window.Battle && Battle.spellTargetWhy ? Battle.spellTargetWhy({ kind: 'spell', id: s.id, who: 'foes', attack: true, picked: [] }, id) : null; } catch (x) { return null; } };
          const nx = list.map(enemyById).find(x => x && x.hp > 0) || [enemyById(S.targetId)].find(x => x && x.hp > 0 && !why(x.id));
          if (nx) { lines.push(`↪️ ${e.name} is already down: this ${i.rays ? 'ray' : 'beam'} goes to ${nx.name}.`); e = nx; tid = nx.id; }
        }
        if (e && e.hp <= 0) { lines.push(`${e.name} is already down.`); continue; }
        let r = d20Test('attack', spellAbility() || 'int', { adv: reasons.length > 0, reasons, target: e, ranged: i.attack === 'ranged' });
        let extra = (r.extra && r.extra.total) || 0;
        let total = r.roll + attackBonus() + extra - r.penalty;
        // a miss is offered the same rerolls and bonuses as a weapon attack's (Heroic Inspiration, Lucky...): js/magic.js
        // Seeking Spell (armed beforehand) rerolls a plain miss before the rerolls that cost a resource are offered
        const ac0 = e ? (parseInt(e.ac) || 10) : null;
        if (!r.autoFail && r.roll !== 20 && (r.roll === 1 || (ac0 != null && total < ac0)) && window.Metamagic && Metamagic.seek && Metamagic.seek()) {
          lines.push(`🔮 Seeking Spell: the miss (d20${r.raw} = ${total}) is rerolled.`);
          r = d20Test('attack', spellAbility() || 'int', { adv: reasons.length > 0, reasons, target: e, ranged: i.attack === 'ranged' });
          extra = (r.extra && r.extra.total) || 0; total = r.roll + attackBonus() + extra - r.penalty;
        }
        const o = spellAttackOutcome(r, total, ac0);
        const hit = o.hit, verdict = hit ? (o.crit ? '**CRITICAL HIT**' : '**HIT**') : '**MISS**';
        // when a feature stepped in, its note comes first and the verdict after it (as on a weapon attack)
        lines.push(`🔮 ${count > 1 ? `${i.strikes ? 'Strike' : i.upcastTargets ? 'Attack' : i.cantripBeams ? 'Beam' : 'Ray'} ${n + 1}` : 'Spell attack'}${e ? ` → ${e.name}` : ''}: d20${r.raw} ${fmtMod(attackBonus())}${extra ? r.extra.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**${e ? ` vs AC ${e.ac}` : ''}${o.note ? '' : `: ${verdict}`}${r.notes.length ? `\n*${r.notes.join('; ')}*` : ''}${o.note ? `\n*${o.note}*\n${verdict}` : ''}`);
        if (hit && i.damage) {
          const d = rollDamage(i, slot, s, o.crit);
          const more = (window.SpellFX && e ? SpellFX.hitParts(e, o.crit) : []).concat(riderParts(e, o.crit));          // Hex; feature riders (Celestial Revelation)
          more.forEach(x => addPart(d, x));
          if (window.KnockOut && e) KnockOut.melee = i.attack === 'melee';      // a melee spell attack can knock out too (js/knockout.js)
          lines.push(`Damage: ${d.text} = **${d.total}**${e ? `\n${hurt(e, d.total, d)}${addLater(e, i, slot, s)}` : ''}`);
          if (window.KnockOut) KnockOut.melee = false;
          if (e && i.nextAttackAdv && e.hp > 0) addEffect(e.id, { name: s.name, mods: { attackersAdv: true }, source: P.activeId, rounds: 1, oneShot: true });
          if (e && i.drain) {      // Vampiric Touch: half the Necrotic damage dealt (after the foe's Resistance or Immunity) comes back as Hit Points
            const nec = d.byType.necrotic || 0, dealt = window.Situations && nec ? Situations.foeDamage(e, nec, { necrotic: nec }, { spell: true, magical: true }).amount : nec, n = Math.floor(dealt * i.drain);
            lines.push(n > 0 ? `💚 ${who()} ${verbFor(who(), 'regains')} **${healMember(P.activeId, n)}** HP (half of the ${dealt} Necrotic damage dealt).` : `${s.name}: no Necrotic damage dealt, no Hit Points regained.`);
          }
        } else if (!hit && i.missHalf && i.damage && e) {
          const d = rollDamage(i, slot, s, false), half = Math.floor(d.total / 2);
          lines.push(`${i.level ? 'On a miss' : 'Potent Cantrip'}: ${d.text} = ${d.total}, half on a miss: **${half}**\n${hurt(e, half, d)}`);
        }
        // a hit's condition, with or without damage (Grave Grasp). condTurn: until the start of your next turn (Conjure Fey), so one already there is left alone
        if (hit && e && i.condition && e.hp > 0 && !(i.condTurn && (e.conditions || {})[i.condition]) && setEnemyCondition(e.id, i.condition, true, P.activeId)) {
          const held = conc || (repeat ? S.concentration : null);
          if (i.condTurn) e.conditions[i.condition].turn = true; else if (held && held.conds) held.conds.push({ enemyId: e.id, cond: i.condition });
        }
        if (i.burst && e) burst(e, i, slot, s, dc, lines, later);       // Ice Knife: hit or miss, the shard explodes
        // Repelling Blast: each hit of a Warlock damage cantrip pushes a Large or smaller foe 10 ft straight away (after the cast is written)
        if (hit && e && i.damage && !(i.level > 0) && repels(s, e)) later.push(() => { if (e.hp > 0 && S.enemies.includes(e) && window.Range && Range.push) Range.push(e, 10); });
      }
    } else if (i.save) {
      i = hurtInfo(i, targets);
      const d = i.damage && !i.prismatic ? rollDamage(i, slot, s, false) : null;
      if (d) lines.push(`Damage roll: ${d.text} = **${d.total}**${i.saveRider ? ' (dealt whatever the save)' : i.saveHalf ? ' (half on a success)' : ''}`);
      if (i.prismatic) prismatic(i, slot, s, dc, targets, lines, later, conc);
      (i.prismatic ? [] : targets).forEach(tid => {
        if (isMemberId(tid)) { if (window.Areas) later.push(() => Areas.hitMember(tid, i, dc, d, s, !i.area)); return; }   // a party member in the area, or picked on their card (js/areas.js)
        const e = enemyById(tid); if (!e || e.hp <= 0) return;
        if (i.undeadHeal && /undead/i.test(foeType(e))) {      // Stygian Blast: an Undead makes no save and regains Hit Points
          const r = rollDice(i.undeadHeal), hp0 = parseInt(e.hp) || 0; e.hp = Math.min(parseInt(e.maxHp) || hp0, hp0 + r.total);
          lines.push(`💀 ${e.name} is Undead: no save, it regains **${e.hp - hp0}** HP (${r.text} = ${r.total}). ${e.name}: ${e.hp}/${e.maxHp} HP`); return;
        }
        if (!d && i.condition && window.Situations && Situations.condImmune(e, i.condition)) { lines.push(`🛡️ ${e.name} is immune to the ${cap(i.condition)} condition: no save to make.`); return; }   // nothing rides on the save (no Legendary Resistance spent)
        const sv = sleepProof(e, s) || enemySave(e, i.save, dc, i.condition ? 'effect' : 'damage'); lines.push(sv.line);
        if (d) {
          let amt = i.saveRider ? d.total : sv.ok ? (i.saveHalf ? Math.floor(d.total / 2) : 0) : d.total, dd = d;
          if (amt) {
            // a feature's extra damage when your spell damages it (Celestial Revelation), whole even on a half-damage save
            const xs = riderParts(e, false, true).concat(curseParts(e));
            if (xs.length) { dd = Object.assign({}, d, { byType: Object.assign({}, d.byType) }); xs.forEach(x => { amt += x.amount; const k = String(x.type || '').toLowerCase(); dd.byType[k] = (dd.byType[k] || 0) + x.amount; }); lines.push(`↳ + ${xs.map(x => x.text).join(' + ')}`); }
            lines.push(`↳ ${hurt(e, amt, dd, true)}${sv.ok ? '' : addLater(e, i, slot, s)}`);
          }
        }
        if (!sv.ok && i.condition && e.hp > 0 && setEnemyCondition(e.id, i.condition, true, P.activeId)) { if (conc) conc.conds.push({ enemyId: e.id, cond: i.condition }); if (noteRepeatSave(e, s, i, dc) && conc) conc.held = true; }
        const push = !sv.ok && /pushed (\d+) feet away from you/i.exec(String(i.text || ''));   // Thunderwave: a failed save pushes it away (after the cast is written)
        if (push && window.Range && Range.push) later.push(() => { if (e.hp > 0 && S.enemies.includes(e)) Range.push(e, parseInt(push[1])); });
      });
      if (!targets.length) lines.push(`Save DC ${dc} ${i.save.toUpperCase()}: pick targets to roll their saves.`);
    } else if (i.damage && i.damage.length) {
      // No attack or save (Magic Missile, or damage typed on the sheet): split darts across the targets
      const darts = i.darts ? maxTargets(i, slot) : 1;
      const list = targets.length ? targets : [null];
      for (let n = 0; n < darts; n++) {
        const tid = list[n % list.length]; const e = tid ? enemyById(tid) : null;
        if (i.killAt && e && e.hp > 0 && e.hp <= i.killAt) { lines.push(`☠️ ${e.name} has ${e.hp} Hit Points (${i.killAt} or fewer): it dies. ${slay(e)}`); continue; }
        const d = rollDamage(i, slot, s, false);
        if (e && !i.typed && e.hp > 0) riderParts(e, false).concat(n < list.length ? curseParts(e) : []).forEach(x => addPart(d, x));   // Celestial Revelation; Bestow Curse (once a target)
        // the darts strike together (SRD 5.2.1): one aimed at a foe an earlier dart dropped still goes there, and does nothing more
        const gone = e && !i.typed && n > 0 && e.hp <= 0;
        lines.push(`${darts > 1 ? `Dart ${n + 1}` : 'Damage'}${e ? ` → ${e.name}` : ''}: ${d.text} = **${d.total}**${gone ? ` · ${e.name} is already down (the darts strike at the same time)` : e && !i.typed ? ` · ${hurt(e, d.total, d)}` : ''}`);
      }
      if (i.typed) lines.push(`*(Add an attack or save on the Spells page (🧝 Character tab), or use the 🩸 box on the target to apply it.)*`);
    } else {
      const t = i.text ? i.text.slice(0, 220) + (i.text.length > 220 ? '…' : '') : '';
      if (t) lines.push(`*${t}*`);
    }
    // Concentration starts with the cast, whatever the saves (Hold Person with every target saving too). held is written either
    // way, so a reload does not take a Hold Person nobody failed for an old save and end it (migrateHeld, js/state.js)
    if (conc) { conc.held = !!conc.held; S.concentration = conc; lines.push(`🧠 Concentrating on ${s.name}.`); }
    if (spellAbility() && !fx && !i.heal && !i.effect && !i.attack && !i.save && !(i.damage && i.damage.length) && !i.stabilize) lines.push(`↳ Save DC ${dc} · Spell attack ${fmtMod(attackBonus())}`);
    logMsg(lines.join('\n'));
    if (window.SpellFX && !repeat && i.attack) SpellFX.acted('casts a spell');   // Invisibility ends right after the attack roll, which it gave Advantage
    // Sculpt Spells (Evoker 6): 1 + the spell's level party members caught in the caster's Evocation save spell succeed and take no damage (js/areas.js)
    SP.sculpt = !repeat && i.save && sculpts(s, i) ? { left: 1 + (slot || i.level || 0) } : null;
    try { later.forEach(f => { try { f(); } catch (err) { console.error('area', err); } }); } finally { SP.sculpt = null; }
    saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay();
    return true;
  }
  // ---------- saves repeated at the end of the target's turns ----------
  // Sleep: Incapacitated until the end of its next turn, then a second save: fail = Unconscious for the
  // duration, and damage wakes it. Hold Person and the like: a new save at the end of each of its turns.
  function repeatMode(s, i) {
    const text = String(i.text || (window.SRDEngine && SRDEngine.SPELLS && (Object.values(SRDEngine.SPELLS).find(x => x.name === s.name) || {}).text) || '');
    return /^sleep$/i.test(s.name) ? 'sleep' : i.repeatDamage || /end of (each of )?its turns?[^.]{0,80}repeats? the sav|repeats? the sav[^.]{0,60}end of each of its turns/i.test(text) ? 'repeat'
      : /after moving in this way, (a|the) target repeats the sav/i.test(text) ? 'moved' : null;      // Compulsion: only on a turn it was made to move (x.moved)
  }
  function noteRepeatSave(e, s, i, dc) {
    const mode = repeatMode(s, i);
    if (!mode) return null;
    e.spellSave = Object.assign({ spell: s.name, cond: i.condition, save: i.save, dc, by: P.activeId, mode }, i.repeatDamage ? { dmg: i.repeatDamage } : {});   // Weird: 5d10 on each failed save
    return mode;
  }
  // A Concentration spell whose whole job is holding creatures (Sleep, Hold Person, Weird...: conc.held) ends once none is
  // held any more: each woke, shook it off or is down. Nothing to concentrate on, so no Concentration saves for it later.
  function concFreed(by, spell) {
    const c = concOf(by); if (!c || !c.held || c.spell !== spell) return;
    const same = k => String(k) === String(by);
    const held = (c.conds || []).some(k => { const e = enemyById(k.enemyId); return e && e.hp > 0 && !e.gone && e.conditions && e.conditions[k.cond]; });
    const fx = S.enemies.some(e => (e.effects || []).some(x => same(x.source) && x.conc)) || P.members.some(m => ((m.id === P.activeId ? S.effects : (m.data || {}).effects) || []).some(x => same(x.source) && x.conc));
    if (held || fx || !memberById(by)) return;
    asMember(by, () => endConcentration(`no creature is under ${c.spell} any more`));
  }
  SP.concFreed = concFreed;
  SP.repeatMode = repeatMode;      // a party member under Sleep, Weird...: the same save again (js/spellrules.js)
  // Saves from before conc.held (December 2026): a Concentration spell that only holds creatures with a save and a condition
  // that is saved against again (Sleep, Hold Person, Weird...) gets the marker it would get when cast now. Returns c.
  SP.migrateHeld = c => {
    if (!c || c.held !== undefined || c.ready || !c.spell) return c;
    const i = info({ name: c.spell });
    if (i.known && i.save && i.condition && repeatMode({ name: c.spell }, i)) c.held = true;
    return c;
  };
  // Sleep: a creature with Immunity to Exhaustion automatically succeeds on its saves (the spell's text)
  const sleepProof = (e, s) => /^sleep$/i.test(s.name) && window.Situations && Situations.condImmune(e, 'exhaustion') ? { ok: true, line: `🛡️ ${e.name} is immune to Exhaustion: it automatically succeeds on the save against **${s.name}**.` } : null;
  const concOf = id => (id === P.activeId ? S.concentration : ((memberById(id) || {}).data || {}).concentration) || null;
  function endTurnSave(e) {
    const x = e.spellSave; if (!x) return;
    if (!e.conditions || !e.conditions[x.cond] || e.hp <= 0) { delete e.spellSave; return; }
    if (x.mode === 'asleep') return;
    if (x.mode === 'moved') { if (!x.moved) return; delete x.moved; }      // Compulsion: no direction named for this turn, no save
    const sv = enemySave(e, x.save, x.dc); const c = concOf(x.by);
    const drop = () => { delete e.conditions[x.cond]; if (c && c.conds) c.conds = c.conds.filter(k => !(String(k.enemyId) === String(e.id) && k.cond === x.cond)); };
    if (sv.ok) { drop(); delete e.spellSave; logMsg(`${sv.line}\n🌟 ${e.name} shakes off **${x.spell}**.`); concFreed(x.by, x.spell); }
    else if (x.mode === 'sleep' && window.Situations && Situations.condImmune(e, 'unconscious')) { drop(); delete e.spellSave; logMsg(`${sv.line}\n🛡️ ${e.name} is immune to the Unconscious condition: **${x.spell}** ends on it.`); concFreed(x.by, x.spell); }
    else if (x.mode === 'sleep') {
      drop(); e.conditions.unconscious = { source: x.by }; foeProne(e, x.by);
      if (c && c.conds) c.conds.push({ enemyId: e.id, cond: 'unconscious' });
      e.spellSave = Object.assign({}, x, { cond: 'unconscious', mode: 'asleep' });
      logMsg(`${sv.line}\n😴 ${e.name} falls **Unconscious** (${x.spell}) until the spell ends or it takes damage.`);
    } else if (x.dmg) { const r = rollDice(x.dmg.dice); logMsg(`${sv.line}\n${e.name} is still ${cap(x.cond)} (${x.spell}) and takes ${r.text} = **${r.total}** ${x.dmg.type}\n${hurt(e, r.total, { byType: { [String(x.dmg.type).toLowerCase()]: r.total } })}`); }
    else logMsg(`${sv.line}\n${e.name} is still ${cap(x.cond)} (${x.spell}).`);
    if (typeof renderEnemies === 'function') renderEnemies();
  }
  wrap('nextTurn', (o, a) => {
    try { const cur = S.combat.active && S.combat.order[S.combat.turn]; const e = cur && !isMemberId(cur.id) ? enemyById(cur.id) : null; if (e && e.spellLater) laterTick(e); if (e && e.spellSave) endTurnSave(e); if (e && e.prism) prismTick(e, 'indigo'); } catch (x) { console.warn(x); }
    return o(...a);
  });
  // damage ends Sleep on that creature
  wrap('damageEnemy', (o, a) => {
    const e = a[0]; const res = o(...a);
    try {
      const x = e && e.spellSave;
      if (x && (x.mode === 'sleep' || x.mode === 'asleep') && (parseInt(a[1]) || 0) > 0 && e.conditions && e.conditions[x.cond]) {
        delete e.conditions[x.cond]; const c = concOf(x.by); if (c && c.conds) c.conds = c.conds.filter(k => String(k.enemyId) !== String(e.id));
        delete e.spellSave;
        // the caster's Concentration ends after this hit is written, when nobody else is still asleep
        Promise.resolve().then(() => { try { concFreed(x.by, x.spell); } catch (err) { console.warn(err); } });
        if (e.hp > 0) return `${res} ${e.name} is jolted out of **${x.spell}**.`;
      } else if (x && e.hp <= 0) Promise.resolve().then(() => { try { concFreed(x.by, x.spell); } catch (err) { console.warn(err); } });     // a held creature dropped
    } catch (err) { console.warn(err); }
    return res;
  });
  SP.endTurnSave = endTurnSave;

  // kind: 'effect' (a condition or other effect rides on the save) or 'damage' (plain damage), for Legendary Resistance (js/monsters.js)
  // spell: false for a save that isn't against a spell (Concentration, js/monsters.js), so Magic Resistance doesn't apply
  // from: the creature the effect comes from, for cover (another foe's area, js/monsters.js); the character on screen otherwise
  // What a foe's effects add to its save: dice (Bane −1d4, Bless) and flat amounts (Slow: −2 to DEX saves). {extra, xt: the log text}
  function saveDice(e, abil) {
    let extra = 0, xt = '';
    (e.effects || []).forEach(x => { const dd = x.mods && x.mods.saveBonusDice; if (!dd) return; const neg = String(dd).startsWith('-'); const rr = rollDice(String(dd).replace(/^-/, '')); extra += neg ? -rr.total : rr.total; xt += ` ${neg ? '−' : '+'} ${rr.text} (${x.name})`; });
    (e.effects || []).forEach(x => { const by = x.mods && x.mods.saveBonusBy; if (by && by[abil]) { extra += by[abil]; xt += ` ${by[abil] < 0 ? '−' : '+'} ${Math.abs(by[abil])} (${x.name})`; } });     // Slow: −2 to DEX saves
    return { extra, xt };
  }
  function enemySave(e, abil, dc, kind = 'effect', spell = true, from = P.activeId) {
    const r = enemyRestrictions(e);
    const name = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' }[abil] || abil;
    if ((r.autoFailSaves || []).includes(abil)) { const lr0 = window.Monsters && Monsters.legendaryResist ? Monsters.legendaryResist(e, kind) : ''; return { ok: !!lr0, line: `🎯 ${e.name} ${name} save: **automatic failure**.${lr0 ? '\n' + lr0 : ''}` }; }
    const cv = coverSave(e, abil, from), sb = baseSaveBonus(e, abil) + cv;
    const hd = spell && !!(window.Metamagic && Metamagic.heighten && Metamagic.heighten());      // Heightened Spell: Disadvantage on this save
    // Magic Resistance against spells, Restrained on DEX, effects on the foe (Enlarge/Reduce on Strength saves, its Dodge)
    const ed = saveEdge(e, abil, spell), advWhy = ed.adv, disWhy = [hd && 'Heightened Spell', ...ed.dis].filter(Boolean);
    const mode = advWhy.length && !disWhy.length ? 'adv' : disWhy.length && !advWhy.length ? 'dis' : 'none';
    const r1 = die(20), r2 = mode !== 'none' ? die(20) : 0, roll = mode === 'dis' ? Math.min(r1, r2) : Math.max(r1, r2);
    const { extra, xt } = saveDice(e, abil);
    const total = roll + sb + extra, ok = total >= dc;
    const bi = !ok && window.Monsters && Monsters.burst ? Monsters.burst(e, dc - total) : '';     // Burst of Ingenuity: +2 from a nearby sphinx
    const lr = !ok && !bi && window.Monsters && Monsters.legendaryResist ? Monsters.legendaryResist(e, kind) : '';
    return { ok: ok || !!lr || !!bi, line: `🎯 ${e.name} ${name} save: d20${mode !== 'none' ? `[${r1},${r2}]` : `(${roll})`} ${fmtMod(sb)}${cv ? ` (cover +${cv})` : ''}${xt} = **${total}** vs DC ${dc}: ${ok ? 'success' : '**fail**'}${mode === 'adv' ? ` *(Advantage: ${advWhy.join(', ')})*` : mode === 'dis' ? ` *(Disadvantage: ${disWhy.join(', ')})*` : advWhy.length ? ` *(${[...disWhy, ...advWhy].join(' and ')} cancel out)*` : ''}${bi ? '\n' + bi : ''}${lr ? '\n' + lr : ''}` };
  }
  // The cast's own block (✨ ... casts X, its rolls) comes first in the log; what was written while it resolved (🎯 Worg is
  // Incapacitated, a Concentration that ended for the new one...) follows it, in order, instead of standing above the cast.
  window.castSpell = function (...a) { return logHeadFirst(/^✨ \*\*/, () => castSpell.apply(this, a)); };
  // an Auto companion's cantrip rolls its damage and its target's save the way a cast does (js/party.js rollSpellAttackAndDamage)
  SP.rollDamage = rollDamage; SP.enemySave = enemySave; SP.saveDice = saveDice;

  // ---------- turn ticks and damage hooks ----------
  // Effects with a round count tick down at the start of their owner's turn; Concentration counts on the caster's turn.
  wrap('startOfPlayerTurn', (o, a) => {
    const res = o(...a);
    const ended = [];
    S.effects = (S.effects || []).filter(x => { if (x.rounds == null) return true; x.rounds--; if (x.rounds <= 0) { ended.push(x.name); return false; } return true; });
    S.enemies.forEach(e => { if (e.effects) e.effects = e.effects.filter(x => !(x.source === P.activeId && x.oneShot)); });
    S.enemies.forEach(e => Object.keys(e.conditions || {}).forEach(k => { const c = e.conditions[k]; if (c && c.turn && c.source === P.activeId) delete e.conditions[k]; }));      // Conjure Fey's Frightened
    if (ended.length) logMsg(`⌛ Ended: ${ended.join(', ')}.`);
    if (S.concentration && S.combat.active) { S.concentration.rounds = (S.concentration.rounds || 10) - 1; if (S.concentration.rounds <= 0) endConcentration('duration over'); }
    S.enemies.slice().forEach(e => { if (e.prism && e.prism.violet && String(e.prism.violet.by) === String(P.activeId)) prismTick(e, 'violet'); });     // Prismatic Spray's Violet ray
    return res;
  });
  wrap('setCondition', (o, a) => { const res = o(...a); if (a[1]) incapCheck(); return res; });
  wrap('hpChanged', (o, a) => { const res = o(...a); incapCheck(); return res; });
  wrap('damagePlayer', (o, a) => { const before = parseInt($('charHP').value) || 0; const res = o(...a); const amt = parseInt(a[0]) || 0; if (window.SpellFX) SpellFX.afterDamage(); if (amt > 0 && before > 0) concentrationCheck(amt); return res; });
  wrap('endCombat', (o, a) => {
    const res = o(...a);
    // combat-length effects stay until their duration; one-shot marks go
    S.enemies.forEach(e => { if (e.effects) e.effects = e.effects.filter(x => !x.oneShot); Object.keys(e.conditions || {}).forEach(k => { if (e.conditions[k] && e.conditions[k].turn) delete e.conditions[k]; }); });
    return res;
  });
  // Time passing outside combat (rests): spell effects and Concentration count down in rounds (10 a minute).
  function passTime(minutes, why) {
    const r = minutes * 10, ended = [];
    S.effects = (S.effects || []).filter(x => { if (x.rounds == null) return true; x.rounds -= r; if (x.rounds <= 0) { ended.push(x.name); return false; } return true; });
    if (ended.length) logMsg(`⌛ Ended (${why}): ${ended.join(', ')}.`);
    if (S.concentration) { S.concentration.rounds = (S.concentration.rounds || 10) - r; if (S.concentration.rounds <= 0) endConcentration(`${why}: its duration ran out`); }
  }
  // The clock for the whole party (the campaign's time, copying spells, harvesting): each hero off screen with a timed effect or
  // Concentration comes on screen for it (Concentration ends through their sheet), then the one who was. A rest stays per hero (wrap below).
  function partyTime(minutes, why) {
    const back = P.activeId, timed = d => !!d && (!!d.concentration || (d.effects || []).some(x => x && x.rounds != null));
    passTime(minutes, why);
    P.members.filter(m => m.id !== back && timed(m.data)).forEach(m => { switchMember(m.id, true); passTime(minutes, why); });
    if (P.activeId !== back) { saveData(); switchMember(back, true); }
  }
  SP.passTime = partyTime;
  const together = () => { try { return typeof partyResting !== 'undefined' && !!partyResting; } catch (e) { return false; } };     // js/party.js
  // Asleep from something with time of its own left (a sleep poison): a rest or a level-up doesn't end it (also js/campaignsync.js).
  SP.sleepsOn = () => { const c = S.conditions || {}, u = c.unconscious; return !!u && !!(u.mins || (u.mon && u.mon.link && (c[u.mon.link] || {}).mins)); };
  // Waking up after a rest: no leftover Unconscious from 0 HP, and you stand up.
  function wakeUp() {
    if ((parseInt($('charHP').value) || 0) <= 0 || SP.sleepsOn()) return;
    const c = S.conditions || {}; const gone = [];
    if (c.unconscious) { delete c.unconscious; gone.push('Unconscious'); }
    if (c.prone) { delete c.prone; gone.push('Prone'); }
    if (gone.length) { S.deathSaves = { successes: 0, failures: 0 }; logMsg(`🌅 ${who()} ${verbFor(who(), 'is')} up: no longer ${gone.join(' or ')}.`); }
  }
  SP.wakeUp = wakeUp;
  // one hero resting alone: the hours pass for the others too; a party rest passes them once, on each sheet as it rests
  wrap('takeLongRest', (o, a) => { const res = o(...a); if (S.concentration) endConcentration('long rest'); S.effects = []; (S.spells || []).forEach(s => { delete s.freeUsed; }); if (!together()) partyTime(480, 'long rest'); wakeUp(); saveData(); return res; });
  wrap('takeShortRest', (o, a) => Promise.resolve(o(...a)).then(res => { (together() ? passTime : partyTime)(60, 'short rest'); wakeUp(); saveData(); return res; }));
})();
