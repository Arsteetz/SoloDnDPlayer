// =====================================================================
// ENGINE: SRD 5.2.1 RULES (pure functions)
// Rules from the System Reference Document 5.2.1 (CC-BY-4.0). Nothing here
// touches the page or the game state directly: functions take creatures
// (plain objects, see core.js makeCreature) and return results.
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};

  const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const SKILLS = { athletics: 'str', acrobatics: 'dex', sleight: 'dex', stealth: 'dex', arcana: 'int', history: 'int', investigation: 'int', nature: 'int', religion: 'int', animal: 'wis', insight: 'wis', medicine: 'wis', perception: 'wis', survival: 'wis', deception: 'cha', intimidation: 'cha', performance: 'cha', persuasion: 'cha' };
  // Monster stat blocks write skills out in full ("sleight of hand", "animal handling").
  const SKILL_ALIASES = { 'sleight of hand': 'sleight', 'animal handling': 'animal' };
  const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];

  // SRD 5.2.1 "Rules Glossary" conditions, summarized.
  const CONDITIONS = {
    blinded: "Can't see; fails checks that need sight. Attack rolls against it have Advantage; its attack rolls have Disadvantage.",
    charmed: "Can't attack the charmer or target it with harmful effects. The charmer has Advantage on social checks against it.",
    deafened: "Can't hear; fails checks that need hearing.",
    exhaustion: "Cumulative levels 1-6. d20 Tests -2 per level, Speed -5 ft per level. Dies at level 6. A Long Rest removes 1 level.",
    frightened: "Disadvantage on ability checks and attack rolls while the source of fear is within line of sight. Can't willingly move closer to it.",
    grappled: "Speed 0. Disadvantage on attack rolls against any target other than the grappler. The grappler can move it.",
    incapacitated: "Can't take actions, Bonus Actions or Reactions. Concentration is broken. Can't speak. Disadvantage on Initiative.",
    invisible: "Advantage on Initiative. Attack rolls against it have Disadvantage; its attack rolls have Advantage (unless the attacker or target can see it).",
    paralyzed: "Incapacitated, Speed 0. Fails Strength and Dexterity saves. Attack rolls against it have Advantage. A hit from within 5 feet is a Critical Hit.",
    petrified: "Turned to stone. Incapacitated, Speed 0. Attack rolls against it have Advantage. Fails Strength and Dexterity saves. Resistance to all damage. Immune to Poisoned.",
    poisoned: "Disadvantage on attack rolls and ability checks.",
    prone: "Can only crawl or stand up (half Speed). Disadvantage on its attack rolls. Attack rolls against it have Advantage within 5 feet, Disadvantage otherwise.",
    restrained: "Speed 0. Attack rolls against it have Advantage; its attack rolls have Disadvantage. Disadvantage on Dexterity saves.",
    stunned: "Incapacitated. Fails Strength and Dexterity saves. Attack rolls against it have Advantage.",
    unconscious: "Incapacitated and Prone, drops what it holds. Speed 0. Fails Strength and Dexterity saves. Attack rolls against it have Advantage. A hit from within 5 feet is a Critical Hit. Unaware of surroundings."
  };
  // Conditions that bring others with them.
  const IMPLIES = { paralyzed: ['incapacitated'], petrified: ['incapacitated'], stunned: ['incapacitated'], unconscious: ['incapacitated', 'prone'] };

  // Standard actions any creature can take on its turn (SRD "Actions").
  const STANDARD_ACTIONS = {
    attack: 'Make an attack with a weapon or an Unarmed Strike.',
    dash: 'Gain extra movement equal to your Speed for this turn.',
    disengage: "Your movement doesn't provoke Opportunity Attacks for the rest of the turn.",
    dodge: 'Until the start of your next turn, attack rolls against you have Disadvantage and you make Dexterity saves with Advantage (lost if Incapacitated or Speed is 0).',
    help: "Give an ally Advantage on its next ability check or attack roll against an enemy within 5 feet of you, before your next turn.",
    hide: 'Make a DC 15 Dexterity (Stealth) check while Heavily Obscured or behind cover. On a success you have the Invisible condition until found.',
    influence: 'Try to change the attitude of a monster or NPC with a Charisma or Wisdom check.',
    magic: 'Cast a spell, use a magic item or a magical feature.',
    ready: 'Prepare an action to take as a Reaction to a trigger you choose.',
    search: 'Make a Wisdom check (Insight, Medicine, Perception or Survival).',
    study: 'Make an Intelligence check (Arcana, History, Investigation, Nature or Religion).',
    utilize: 'Use a nonmagical object.'
  };

  const XP_BY_CR = { '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900, '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000, '14': 11500, '15': 13000, '16': 15000, '17': 18000, '18': 20000, '19': 22000, '20': 25000, '21': 33000, '22': 41000, '23': 50000, '24': 62000, '25': 75000, '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000 };
  // XP budget per character, by level: [Low, Moderate, High] (SRD "Combat Encounter Difficulty").
  const XP_BUDGET = [null, [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100], [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800], [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000]];

  const mod = score => Math.floor(((parseInt(score) || 10) - 10) / 2);
  const pbForLevel = level => 2 + Math.floor((Math.max(1, Math.min(20, level || 1)) - 1) / 4);
  const crValue = cr => (String(cr).includes('/') ? (([a, b]) => a / b)(String(cr).split('/').map(Number)) : Number(cr) || 0);
  const pbForCR = cr => Math.max(2, 2 + Math.floor((Math.max(1, crValue(cr)) - 1) / 4));

  // --- condition helpers ---
  function hasCond(c, name) {
    const conds = c.conditions || {};
    if (conds[name]) return true;
    return Object.keys(conds).some(k => (IMPLIES[k] || []).includes(name));
  }
  function condSource(c, name) { const x = (c.conditions || {})[name]; return x ? x.source : null; }
  const isIncapacitated = c => hasCond(c, 'incapacitated');

  // --- sight (2024 rules) ---
  // A creature can't see another when it is Blinded, when the other is Invisible, or when the
  // other is in darkness or heavily obscured (target.obscured: 'dark' | 'heavy'). Blindsight sees
  // everything (in range; range isn't tracked), Truesight and See Invisibility (effect mod
  // seeInvisible) see the Invisible and through magical darkness, Darkvision sees in darkness.
  const sense = (c, name) => new RegExp(name, 'i').test(String(c.senses || '')) || (c.effects || []).some(e => e.mods && e.mods['sense' + name]);
  function sightBlocker(viewer, target) {
    if (!viewer || !target || viewer === target) return null;
    const blind = sense(viewer, 'blindsight');
    if (blind) return null;
    if (hasCond(viewer, 'blinded')) return `${viewer.name || 'it'} is Blinded`;
    const tru = sense(viewer, 'truesight') || (viewer.effects || []).some(e => e.mods && e.mods.seeInvisible);
    const outlined = (target.effects || []).some(e => e && e.name === 'Faerie Fire');      // Faerie Fire: it can't benefit from the Invisible condition
    if (hasCond(target, 'invisible') && !tru && !outlined) return `${target.name || 'the target'} is Invisible`;
    // magical darkness (the Darkness spell: target.magicDark) is seen through with Truesight or Devil's Sight; fog is not
    if (target.obscured === 'heavy' && !(target.magicDark && (tru || sense(viewer, 'devil.s sight')))) return `${target.name || 'the target'} is heavily obscured`;
    if (target.obscured === 'dark' && !sense(viewer, 'darkvision') && !sense(viewer, 'truesight')) return `${target.name || 'the target'} is in darkness`;
    return null;
  }
  const canSee = (viewer, target) => !sightBlocker(viewer, target);
  const isDown = c => c.hp <= 0 || c.dead;

  // Active "effects" (Dodge, Help, Bless...) are on c.effects: [{id, name, mods:{...}}].
  const effectMods = c => (c.effects || []).map(e => e.mods || {});

  // --- bonuses ---
  function abilityMod(c, abil) { return mod((c.abilities || {})[abil]); }
  function saveBonus(c, abil) {
    if (c.saveBonuses && c.saveBonuses[abil] !== undefined) return c.saveBonuses[abil];
    return abilityMod(c, abil) + ((c.saveProf || []).includes(abil) ? (c.pb || 2) : 0);
  }
  function normSkill(skill) { if (!skill) return null; const s = String(skill).toLowerCase(); return SKILL_ALIASES[s] || s; }
  function checkBonus(c, abil, skill) {
    skill = normSkill(skill);
    if (skill) {
      if (c.skillBonuses && c.skillBonuses[skill] !== undefined) return c.skillBonuses[skill];
      abil = abil || SKILLS[skill];
      const prof = (c.skillProf || {})[skill]; // 0 / 1 / 2 (expertise)
      return abilityMod(c, abil) + Math.floor((c.pb || 2) * (prof || 0));
    }
    return abilityMod(c, abil);
  }
  function initiativeBonus(c) { return c.initBonus !== undefined ? c.initBonus : abilityMod(c, 'dex'); }
  function passive(c, skill) { return 10 + checkBonus(c, null, skill || 'perception'); }
  function speedOf(c) {
    // A walking Speed of 0 is 0 (a fish on land), not the 30 ft of a creature with no Speed written. A flyer with no walking Speed
    // (an Allip: 0 ft, Fly 40 ft) moves on its Fly Speed, so it is not at Speed 0.
    const s = c.speed, obj = !!s && typeof s === 'object', w = obj ? s.walk : s;
    // In a fight underwater (c.underwater: the `underwater` action, engine/core.js) a swimmer with no walking Speed is on its Swim Speed.
    const base = w === undefined || w === null || isNaN(w) ? 30 : +w || (obj && (+s.fly || (c.underwater && +s.swim))) || 0;
    if (['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'].some(k => hasCond(c, k))) return 0;
    return Math.max(0, base - 5 * (c.exhaustion || 0));
  }
  // A sheet's Speed box ("30ft", "0ft, fly 40", "0ft, swim 60") as a creature's speed. "0ft" is a walking Speed of 0, not 30 ft:
  // only an empty or unreadable box is 30.
  function sheetSpeed(text) {
    const s = String(text === undefined || text === null ? '' : text), w = parseInt(s), n = re => { const m = re.exec(s); return m ? parseInt(m[1]) || 0 : 0; };
    const o = { walk: isNaN(w) ? 30 : Math.max(0, w) }, fly = n(/fly\s*:?\s*(\d+)/i), swim = n(/swim\s*:?\s*(\d+)/i);
    if (fly) o.fly = fly; if (swim) o.swim = swim;
    return o;
  }
  function acOf(c, cover) {
    const extra = effectMods(c).reduce((a, m) => a + (m.acBonus || 0), 0);
    return (c.ac || 10) + extra + (cover === 'half' ? 2 : cover === 'three-quarters' ? 5 : 0);
  }

  // The Dodge action's effect ('Dodge' on a foe, js/combat.js; 'dodging', engine/features.js): the only effect of its kind that is
  // lost while its owner is Incapacitated or at Speed 0. Blur, Holy Aura and Haste keep protecting a held creature.
  const dodgeLost = (m, c) => /^dodg/i.test(m.name || '') && (isIncapacitated(c) || !(speedOf(c) > 0));
  // Works out Advantage/Disadvantage and automatic results for a d20 Test.
  // kind: 'attack' | 'check' | 'save' | 'initiative' | 'death'
  // opts: { target, ability, skill, ranged, within5, hostileNearby, adv, dis, reasons }
  function d20Modifiers(kind, actor, opts = {}) {
    const adv = [], dis = []; let autoFail = null, autoCrit = null;
    const t = opts.target;
    if (opts.adv) adv.push(typeof opts.adv === 'string' ? opts.adv : 'requested');
    if (opts.dis) dis.push(typeof opts.dis === 'string' ? opts.dis : 'requested');
    effectMods(actor).forEach(m => {
      if (m.adv && m.adv.includes(kind)) adv.push(m.name || 'effect');
      if (m.dis && m.dis.includes(kind)) dis.push(m.name || 'effect');
      if (kind === 'save' && m.advSaves && m.advSaves.includes(opts.ability) && !dodgeLost(m, actor)) adv.push(m.name || 'effect');
      if (kind === 'save' && m.disSaves && m.disSaves.includes(opts.ability)) dis.push(m.name || 'effect');
      // skill-specific: heavy armor (Stealth), etc.
      const sk = kind === 'check' && opts.skill ? normSkill(opts.skill) : null;
      if (sk && m.advSkills && m.advSkills.map(normSkill).includes(sk)) adv.push(m.name || 'effect');
      if (sk && m.disSkills && m.disSkills.map(normSkill).includes(sk)) dis.push(m.name || 'effect');
    });
    // dim light (lightly obscured): Disadvantage on Wisdom (Perception) checks that rely on sight
    if (kind === 'check' && normSkill(opts.skill || '') === 'perception' && (opts.dimLight || actor.obscured === 'dim') && !opts.hearing) dis.push('dim light');
    if (kind === 'attack') {
      (t ? ['poisoned', 'prone', 'restrained'] : ['blinded', 'poisoned', 'prone', 'restrained']).forEach(k => { if (hasCond(actor, k)) dis.push(`attacker ${k}`); });
      // 2024 "Unseen attackers and targets": Advantage if the target can't see you, Disadvantage if you can't see it
      if (t) { const a1 = sightBlocker(t, actor), a2 = sightBlocker(actor, t); if (a1) adv.push(hasCond(t, 'blinded') && / is Blinded$/.test(a1) ? `target blinded (${a1})` : `unseen attacker (${a1})`); if (a2) dis.push(`can't see the target (${a2})`); }
      if (hasCond(actor, 'frightened')) dis.push('attacker frightened');
      if (hasCond(actor, 'grappled') && t && condSource(actor, 'grappled') && condSource(actor, 'grappled') !== t.id) dis.push('grappled (attacking someone other than the grappler)');
      if (!t && hasCond(actor, 'invisible')) adv.push('attacker invisible');
      if (opts.ranged && opts.hostileNearby) dis.push('ranged attack with an enemy within 5 ft');
      if (opts.ranged && opts.longRange) dis.push('long range');
      if (t) {
        ['paralyzed', 'petrified', 'restrained', 'stunned', 'unconscious'].forEach(k => { if (hasCond(t, k)) adv.push(`target ${k}`); });
        if (hasCond(t, 'prone') && !hasCond(t, 'unconscious')) { if (opts.within5) adv.push('target prone (within 5 ft)'); else dis.push('target prone (not within 5 ft)'); }   // any attack from within 5 ft, ranged too: against a foe next to you it cancels with the ranged attack's own Disadvantage

        effectMods(t).forEach(m => { if (m.attackersDis && !dodgeLost(m, t)) dis.push(`target ${m.name || 'dodging'}`); if (m.attackersAdv) adv.push(`target ${m.name || 'effect'}`); });
        if ((hasCond(t, 'paralyzed') || hasCond(t, 'unconscious')) && opts.within5) autoCrit = 'hit from within 5 ft of a paralyzed/unconscious target';   // any attack that hits, ranged too (SRD 5.2.1 Paralyzed, Unconscious)
      }
    }
    if (kind === 'check') {
      ['frightened', 'poisoned'].forEach(k => { if (hasCond(actor, k)) dis.push(k); });
    }
    if (kind === 'save') {
      if (opts.ability === 'dex' && hasCond(actor, 'restrained')) dis.push('restrained');
      if (['str', 'dex'].includes(opts.ability)) {
        const k = ['paralyzed', 'petrified', 'stunned', 'unconscious'].find(x => hasCond(actor, x));
        if (k) autoFail = `${k}: automatically fails Strength and Dexterity saves`;
      }
      if (opts.ability && (actor.saveAdv || []).some(s => s === opts.ability || (opts.against && s === opts.against))) adv.push('trait');
    }
    if (kind === 'initiative') {
      if (hasCond(actor, 'invisible')) adv.push('invisible');
      if (isIncapacitated(actor)) dis.push('incapacitated');
      // 2024: Initiative is a Dexterity check, so conditions that affect checks apply
      ['frightened', 'poisoned'].forEach(k => { if (hasCond(actor, k)) dis.push(k); });
    }
    (opts.reasons || []).forEach(r => adv.push(r));
    // Cover (opts.cover: 'half' | 'three-quarters' | 'total'): +2 / +5 to the target's AC, or it can't be targeted. The bonus is returned
    // as coverAC and also folded into penalty (subtracting it from the roll is the same as adding it to the AC), so callers apply one or the other.
    let coverAC = 0;
    if (kind === 'attack' && opts.cover === 'total') autoFail = "Total Cover: the target can't be targeted";
    else if (kind === 'attack' && opts.cover) coverAC = opts.cover === 'three-quarters' ? 5 : opts.cover === 'half' ? 2 : 0;
    const penalty = 2 * (actor.exhaustion || 0) + coverAC;
    return { adv, dis, mode: adv.length && !dis.length ? 'adv' : dis.length && !adv.length ? 'dis' : 'normal', autoFail, autoCrit, penalty, cover: coverAC ? opts.cover : null, coverAC };
  }

  // Rolls the d20 for a test using the mode from d20Modifiers.
  function rollD20(rng, mode) {
    const a = rng.die(20), b = (mode === 'adv' || mode === 'dis') ? rng.die(20) : null;
    const kept = mode === 'adv' ? Math.max(a, b) : mode === 'dis' ? Math.min(a, b) : a;
    return { d20: kept, rolls: b === null ? [a] : [a, b], mode };
  }

  // Damage after Resistance / Vulnerability / Immunity (SRD order: adjustments, resistance, vulnerability).
  function adjustDamage(c, amount, type) {
    type = String(type || '').toLowerCase();
    // effects (potions, spells) can add resist / immune / vuln lists in their mods
    const fx = (k) => (c[k] || []).concat(...(c.effects || []).map(e => (e.mods && e.mods[k]) || []));
    const has = (list) => (list || []).some(x => String(x).toLowerCase() === type || String(x).toLowerCase() === 'all');
    if (type && has(fx('immune'))) return { amount: 0, note: `immune to ${type}` };
    let amt = amount, notes = [];
    if (has(fx('resist')) || hasCond(c, 'petrified')) { amt = Math.floor(amt / 2); notes.push(`resists ${type || 'damage'}`); }
    if (has(fx('vuln'))) { amt = amt * 2; notes.push(`vulnerable to ${type}`); }
    return { amount: amt, note: notes.join(', ') };
  }

  function concentrationDC(damage) { return Math.min(30, Math.max(10, Math.floor(damage / 2))); }

  // What a creature can't do right now because of its conditions, and why.
  // Works with engine creatures and with the character sheet's {conditions: {name: true}} shape.
  // blocked keys: action, bonus, reaction, move, speak, attack, standUp
  function restrictions(c) {
    const blocked = {}, notes = [];
    const block = (k, r) => { if (!blocked[k]) blocked[k] = r; };
    const all = ['action', 'bonus', 'reaction', 'move', 'speak', 'attack'];
    if (c.dead) all.forEach(k => block(k, 'dead'));
    else if ((c.hp ?? 1) <= 0) all.forEach(k => block(k, c.stable ? 'stable at 0 HP' : 'at 0 HP (dying)'));
    const inc = ['unconscious', 'paralyzed', 'petrified', 'stunned', 'incapacitated'].find(k => hasCond(c, k));
    if (inc) {
      const r = `${inc} (Incapacitated: no actions, Bonus Actions or Reactions)`;
      ['action', 'bonus', 'reaction', 'attack'].forEach(k => block(k, r));
      block('speak', `${inc}: can't speak`);
    }
    const still = ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'].find(k => hasCond(c, k));
    if (still) block('move', `${still}: Speed 0`);
    else if (speedOf(c) <= 0) block('move', (c.exhaustion || 0) ? `Exhaustion ${c.exhaustion}: Speed 0` : 'Speed 0');
    if (!hasCond(c, 'prone')) block('standUp', 'not prone');
    else if (still) block('standUp', `${still}: Speed 0, can't stand up`);
    const src = n => { const x = (c.conditions || {})[n]; return x && typeof x === 'object' ? x.source || null : null; };
    const cantAttack = hasCond(c, 'charmed') && src('charmed') ? [src('charmed')] : [];
    const cantApproach = hasCond(c, 'frightened') && src('frightened') ? [src('frightened')] : [];
    const autoFailSaves = ['paralyzed', 'petrified', 'stunned', 'unconscious'].some(k => hasCond(c, k)) ? ['str', 'dex'] : [];
    if (hasCond(c, 'prone') && !still) notes.push('Prone: crawling costs 1 extra foot per foot; standing up costs half Speed; Disadvantage on attacks.');
    if (hasCond(c, 'frightened')) notes.push("Frightened: Disadvantage on checks and attacks while it sees the source; can't move closer to it.");
    if (hasCond(c, 'charmed')) notes.push("Charmed: can't attack or harm the charmer.");
    if (hasCond(c, 'grappled')) notes.push('Grappled: Speed 0; Disadvantage on attacks against anyone but the grappler. Use Escape (action) to break free.');
    if (hasCond(c, 'restrained')) notes.push('Restrained: Speed 0; Disadvantage on attacks and Dexterity saves; attacks against it have Advantage.');
    if (hasCond(c, 'blinded')) notes.push("Blinded: fails checks that need sight; Disadvantage on attacks.");
    if (hasCond(c, 'deafened')) notes.push("Deafened: fails checks that need hearing.");
    if (hasCond(c, 'poisoned')) notes.push('Poisoned: Disadvantage on attacks and ability checks.');
    if (hasCond(c, 'invisible')) notes.push('Invisible: Advantage on attacks; attacks against it have Disadvantage.');
    if (hasCond(c, 'petrified')) notes.push('Petrified: Resistance to all damage, immune to Poisoned.');
    if (autoFailSaves.length) notes.push('Automatically fails Strength and Dexterity saves.');
    if (c.exhaustion) notes.push(`Exhaustion ${c.exhaustion}: d20 Tests -${2 * c.exhaustion}, Speed -${5 * c.exhaustion} ft.`);
    return { blocked, speed: speedOf(c), cantAttack, cantApproach, failsSight: hasCond(c, 'blinded'), failsHearing: hasCond(c, 'deafened'), autoFailSaves, notes };
  }

  // Encounter difficulty for a party of character levels and a list of monster CRs.
  function encounterDifficulty(partyLevels, crs) {
    const xp = crs.reduce((a, cr) => a + (XP_BY_CR[String(cr)] || 0), 0);
    const budget = [0, 1, 2].map(i => partyLevels.reduce((a, l) => a + XP_BUDGET[Math.max(1, Math.min(20, l))][i], 0));
    const rating = xp <= budget[0] ? 'Low' : xp <= budget[1] ? 'Moderate' : xp <= budget[2] ? 'High' : 'Beyond High';
    return { xp, budget: { low: budget[0], moderate: budget[1], high: budget[2] }, rating };
  }

  E.rules = {
    ABILITIES, SKILLS, DAMAGE_TYPES, CONDITIONS, STANDARD_ACTIONS, XP_BY_CR, XP_BUDGET,
    mod, pbForLevel, pbForCR, crValue, hasCond, isIncapacitated, canSee, sightBlocker, isDown, abilityMod, saveBonus, checkBonus, normSkill,
    initiativeBonus, passive, speedOf, sheetSpeed, acOf, restrictions, d20Modifiers, rollD20, adjustDamage, concentrationDC, encounterDifficulty
  };
})(typeof window !== 'undefined' ? window : globalThis);
