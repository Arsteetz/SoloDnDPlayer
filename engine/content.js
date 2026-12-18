// Copied from the desktop app and trimmed to what this site runs. Files named in the comments below that are not in this repo
// (core.js, js/utils.js, engine/README.md, tools/parse_monsters.py, engine.html...) are the desktop app's.
// =====================================================================
// CONTENT PACKS: one data format for feats, subclasses, classes, species,
// spells, magic items and monsters, so a new source (a book you own, homebrew) is
// data, not code. Load after engine/features.js (and engine/spells.js).
//
// A pack is a plain object (a .js file that calls register, or a .json file
// imported from the Rules Browser):
//   SRDEngine.content.register({
//     id: 'phb-2024', name: "Player's Handbook (2024)", private: true, version: 1,
//     feats:      { 'Tough': { cat: 'origin', text: '...', fx: [{ type: 'hp', value: 'level' }] } },
//     subclasses: { 'Battle Master': { cls: 'Fighter', features: [ {name, level, text, ...} ] } },
//     classes:    { 'Artificer': { hitDie: 8, saves: ['con', 'int'], caster: { type: 'half', ability: 'int' },
//                                  skillChoices: { count: 2, options: [...] }, features: [...] } },
//     species:    { 'Goliath': { speed: 35, size: 'Medium', senses: '', traits: [ {name, text, fx, uses...} ] } },
//     backgrounds: { 'Farmer': { abilities: ['str', 'con', 'wis'], skills: ['animal', 'nature'], feat: 'Tough', tool: "Carpenter's Tools",
//                                kit: { items: [[1, 'Sickle'], [1, 'Shovel']], gp: 30 } } },   // kit: the character creator's starting equipment (A)
//     spells:     { 'Hex': { level: 1, school: 'Enchantment', classes: ['Warlock'], castTime: 'bonus', text: '...' } },
//     spellClasses: { 'acid-arrow': ['Magus'] },   // spells already loaded (by slug) that go on this pack's classes' lists too
//     items:      { 'flame-tongue': { name: 'Flame Tongue', type: 'weapon', rarity: 'rare', attune: true, ... } },
//                 // also: choices [{name, fx, mods}] (pick kept on the inventory line), attuneBy ['Wizard'] | 'spellcaster', training,
//                 // weapon.base, options without charges ({uses, recharge:'dawn'} or cost 0), option use { self: {name, mods, rounds},
//                 // restore: {res, n|dice}, slotBack: max slot level }, up: extra charges for higher slot levels
//     monsters:   { 'Ice Troll': { cr: '9', ac: 15, hp: 105, abilities: {...}, actions: [ {name, text, kind, toHit, damage} ] } },   // SRDEngine.MONSTERS shape
//     mechanics:  { bloodFrenzy: { onHit: [{ if: { melee: true }, cost: { once: 'turn' }, do: [{ damage: '1d6', type: 'necrotic' }] }] } },
//                 // a pack's own triggers as data (a feature names one with hook: 'bloodFrenzy'): docs/mechanics.md
//     hooks:      { divineFury: { onHit(h, ctx, parts) {...} } }   // .js packs only: code for a hook its features name
//   });
// Every entry is checked first. A broken entry is skipped and reported
// (SRDEngine.content.problems(), the Rules Browser's Content tab); the rest
// of the pack still loads. A pack never replaces SRD content.
//
// Features (in feats, classes, subclasses, species) use the format described
// at the top of engine/features.js: uses/recharge/act/fx/toggle/use/hook/choices.
// Loading: the site's own SRD pack is a script tag in index.html; your packs are picked in the app (tracker/packs.js), in any order.
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  const C = E.content = E.content || {};
  const F = () => E.features;
  const G = name => { try { return root.eval(`typeof ${name} !== 'undefined' ? ${name} : null`); } catch (e) { return null; } };   // sheet tables (js/data.js)

  const ABILS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const trainOk = t => typeof t === 'string' && t.split(' ').filter(Boolean).every(k => TRAINING_KEYS.includes(k));
  const TRAINING_KEYS = ['simple', 'martial', 'martialLight', 'martialFL', 'martialFLT', 'martialBow', 'light', 'medium', 'heavy', 'shield'];   // engine/features.js trainingOf
  const DAMAGE = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder', 'all'];
  // Effect types the rules understand (engine/features.js). Anything else is kept as text and reported.
  const FX_TYPES = ['abil', 'abilSet', 'ac', 'acBase', 'adv', 'attacks', 'attackersAdv', 'attune', 'condImmune', 'critRange', 'dmgBonus', 'evasion', 'gwf', 'hp', 'immune', 'improvisedProf', 'init', 'jack',
    'martialArts', 'mastery', 'masteryExtra', 'maxHealing', 'minTotal', 'noAdvAgainst', 'pactWeapon', 'passiveBuff', 'reliable', 'resist', 'save', 'saveProf',
    'sense', 'speed', 'spellAtk', 'spellDC', 'toHit', 'twf', 'ignoreResist', 'keepConcentration', 'noCrit', 'critDice', 'tempHpBonus', 'hdMax', 'dieFloor', 'dieMax', 'healBonus', 'resistSpells', 'attackers', 'd20Dice', 'acMin', 'maxDie', 'freeCunning', 'potionMax', 'unarmedDie', 'rerollOnes'];
  // Programmed triggers (engine/features.js rules). A pack can point a feature at one of these.
  const HOOKS = ['arcaneRecovery', 'archdruid', 'blessedHealer', 'brutalStrike', 'colossusSlayer', 'countercharm', 'cunningStrike', 'cuttingWords', 'darkOnesBlessing',
    'darkOnesLuck', 'deflectAttacks', 'discipleOfLife', 'disciplinedSurvivor', 'divineSmite', 'divineStrike', 'eldritchSmite', 'firesBurn', 'frenzy', 'frostsChill',
    'grappler', 'halflingLuck', 'heroicWarrior', 'hillsTumble', 'holyNimbus', 'hordeBreaker', 'huntersMark',
    'hurlThroughHell', 'improveFate', 'indomitable', 'irresistible', 'lifedrinker', 'martialArts', 'mindlessRage',
    'multiattackDefense', 'naturesWard', 'openHand', 'peerlessAim', 'peerlessSkill', 'perfectFocus', 'persistentRage', 'primalKnowledge', 'primalStrike',
    'radiantStrikes', 'relentlessEndurance', 'relentlessRage', 'retaliation', 'savageAttacker', 'selfRestoration', 'sneakAttack', 'sorcerousRestoration',
    'spellRecall', 'stonesEndurance', 'stormsThunder', 'strokeOfLuck', 'studiedAttacks', 'stunningStrike', 'superiorDefense', 'superiorInspiration', 'superiorPrey',
    'survivor', 'tacticalMind', 'uncannyDodge', 'uncannyMetabolism'];
  const RECHARGE = ['long', 'short', 'shortOne', 'empty'];   // features: Long Rest, Short Rest, 1 back on a Short Rest; empty: a pool you fill in play, emptied by a Long Rest
  const ITEM_RECHARGE = ['dawn', 'long', 'short', 'never']; // items: or dice ("1d6+1" charges at dawn)
  const ACTS = ['action', 'bonus', 'reaction', 'free', 'magic', 'attack'];   // attack: replaces one attack (Breath Weapon)
  const FEAT_CATS = ['origin', 'general', 'fightingStyle', 'epic'];
  const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
  const ITEM_TYPES = ['weapon', 'armor', 'shield', 'ammunition', 'potion', 'ring', 'rod', 'scroll', 'staff', 'wand', 'wondrous'];
  const RARITY = ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'];
  const MON_LISTS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'];   // stat block sections (engine/monsters.js shape)
  const CR_OK = cr => /^(0|1\/8|1\/4|1\/2|[1-9]|[12]\d|30)$/.test(String(cr));
  const ITEM_MODS = ['acBonus', 'attackBonus', 'saveBonus', 'checkBonus', 'attackBonusDice', 'saveBonusDice', 'checkBonusDice', 'adv', 'dis', 'advSaves', 'disSaves',
    'advSkills', 'disSkills', 'attackersDis', 'attackersAdv', 'speedBonus', 'resist', 'immune', 'vuln', 'damageBonus', 'note'];

  const packs = [];          // { id, name, private, version, counts, problems }
  const allProblems = [];    // { pack, type, entry, level: 'error'|'warning', message }

  // ---------- checking ----------
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const kitOk = k => !!(isObj(k) && Array.isArray(k.items) && k.items.every(x => Array.isArray(x) && Number.isInteger(x[0]) && x[0] > 0 && typeof x[1] === 'string') && Number.isFinite(k.gp));   // starting equipment: a background's kit, a class's kits
  function specOk(spec) {
    if (spec === undefined) return true;
    if (isObj(spec)) return Object.keys(spec).every(k => /^\d+$/.test(k) && specOk(spec[k]));
    if (typeof spec === 'number') return isFinite(spec);
    return typeof spec === 'string' && /^(-?\d+|level|pb|halfUp|halfDown|(str|dex|con|int|wis|cha)(Mod|Raw)|\d+\s*\*\s*(level|pb|halfUp|halfDown|(str|dex|con|int|wis|cha)(Mod|Raw)))$/.test(spec.trim());
  }
  // dice: '2d6', '1d10+LEVEL', 'HALFUPd6', 'PB', {1: '1d6', 5: '1d8'}
  // also 'WISd6' (a die per point of modifier), 'MA' / '3*MA' (Martial Arts dice), '1d6+HALFDOWN'
  const diceOk = d => d === undefined || (isObj(d) ? Object.values(d).every(diceOk) : /^\s*([0-9]*|HALFUP|HALFDOWN|PB|LEVEL|STR|DEX|CON|INT|WIS|CHA)d\d+(\s*[+-]\s*([0-9]+|[A-Z]+))*\s*$|^\s*([0-9]+|PB|LEVEL|STR|DEX|CON|INT|WIS|CHA|([0-9]+\*)?MA)(\s*[+-]\s*([0-9]+|[A-Z]+))*\s*$/i.test(String(d)));
  // A hook name is fine when the rules program it, or a pack (this one, or one loaded before) brings code for it.
  const hookOk = n => HOOKS.includes(n) || !!(F().HOOK_CODE && F().HOOK_CODE[n]) || !!(pending.hooks && pending.hooks[n]) || !!(pending.mechanics && pending.mechanics[n]);
  function checkRider(r, w, rep) {
    [].concat(r).forEach(x => {
      if (!isObj(x)) return rep.error(`${w}: rider must be an object ({dice, type, once, cost, save...})`);
      if (x.dice !== undefined && !diceOk(x.dice) && !/^\d*WDIE$/.test(x.dice)) rep.error(`${w}: rider dice ${JSON.stringify(x.dice)} isn't dice`);
      if (x.cost !== undefined && !(isObj(x.cost) && typeof x.cost.res === 'string')) rep.error(`${w}: rider cost must be { res: 'Resource name', n }`);
      if (x.save !== undefined && !(isObj(x.save) && ABILS.includes(x.save.abil))) rep.error(`${w}: rider save must be { abil, dc }`);
      if (x.code !== undefined && !hookOk(x.code)) rep.warn(`${w}: rider code "${x.code}" isn't a hook with code`);
    });
  }
  function checkFx(list, where, rep) {
    if (list === undefined) return;
    if (!Array.isArray(list)) return rep.error(`${where}: fx must be a list`);
    list.forEach((x, i) => {
      if (!isObj(x) || !x.type) return rep.error(`${where}: fx #${i + 1} needs a type`);
      if (!FX_TYPES.includes(x.type)) rep.warn(`${where}: effect type "${x.type}" isn't one the rules apply (kept as text)`);
      if (x.value !== undefined && !Array.isArray(x.value) && typeof x.value !== 'boolean' && !(x.type === 'sense' || x.type === 'martialArts' || x.type === 'attackers' || x.type === 'freeCunning' || x.type === 'unarmedDie') && !specOk(x.value)) rep.error(`${where}: fx "${x.type}" value ${JSON.stringify(x.value)} isn't a number spec`);
      if ((x.type === 'resist' || x.type === 'immune') && (!Array.isArray(x.value) || x.value.some(v => !DAMAGE.includes(String(v).toLowerCase())))) rep.error(`${where}: ${x.type} needs a list of damage types`);
    });
  }
  // A feature: {name, level?, text, uses?, recharge?, act?, fx?, toggle?, choices?, hook?, use?}
  function checkFeature(f, where, rep, o = {}) {
    if (!isObj(f)) return rep.error(`${where}: not an object`);
    const nm = f.name || o.name;
    if (!nm) rep.error(`${where}: needs a name`);
    const w = `${where}${f.name ? ` "${f.name}"` : ''}`;
    if (typeof f.text !== 'string' || !f.text.trim()) rep.error(`${w}: needs text (what it does, in a sentence or two)`);
    if (o.level && !(Number.isInteger(f.level) && f.level >= 1 && f.level <= 20)) rep.error(`${w}: level must be 1-20`);
    if (f.uses !== undefined && !specOk(f.uses)) rep.error(`${w}: uses ${JSON.stringify(f.uses)} isn't a number spec (2, 'pb', 'chaMod', {1:2, 5:3}...)`);
    if (f.recharge !== undefined && !(RECHARGE.includes(f.recharge) || (isObj(f.recharge) && Object.values(f.recharge).every(r => RECHARGE.includes(r))))) rep.error(`${w}: recharge must be one of ${RECHARGE.join(', ')}`);
    if (f.uses !== undefined && f.recharge === undefined) rep.warn(`${w}: has uses but no recharge (Long Rest assumed)`);
    if (f.act !== undefined && !ACTS.includes(f.act)) rep.error(`${w}: act must be one of ${ACTS.join(', ')}`);
    if (f.training !== undefined && !trainOk(f.training)) rep.error(`${w}: training must be a string of ${TRAINING_KEYS.join(', ')}`);
    checkFx(f.fx, w, rep);
    if (f.toggle !== undefined) { if (!isObj(f.toggle)) rep.error(`${w}: toggle must be {endsOn, fx}`); else checkFx(f.toggle.fx, `${w} (toggle)`, rep); }
    if (f.hook !== undefined && !hookOk(f.hook)) rep.warn(`${w}: hook "${f.hook}" has no code in the rules (kept as text)`);
    if (f.rider !== undefined) checkRider(f.rider, w, rep);
    (Array.isArray(f.options) ? f.options : []).forEach(o => { if (isObj(o) && o.rider !== undefined) checkRider(o.rider, `${w} → ${o.name}`, rep); if (isObj(o)) checkFx(o.fx, `${w} → ${o.name}`, rep); if (isObj(o) && !o.name) rep.error(`${w}: every option needs a name`); });
    if (f.pick !== undefined && !(isObj(f.pick) && typeof f.pick.key === 'string' && specOk(f.pick.count))) rep.error(`${w}: pick must be { key: 'Maneuvers', count: 3 or {3: 3, 7: 5} }`);
    if (f.spells !== undefined && !(isObj(f.spells) && Object.entries(f.spells).every(([k, v]) => /^\d+$/.test(k) && Array.isArray(v) && v.every(s => typeof s === 'string')))) rep.error(`${w}: spells must be { level: ['Spell name', ...] }`);
    if (f.poolDie !== undefined && !/^d(4|6|8|10|12)$/.test(String(f.poolDie))) rep.error(`${w}: poolDie must be d4, d6, d8, d10 or d12`);
    if (f.choices !== undefined) {
      if (!Array.isArray(f.choices) || !f.choices.length) rep.error(`${w}: choices must be a non-empty list`);
      else f.choices.forEach((c, i) => { const n = typeof c === 'string' ? c : c && c.name; if (!n) rep.error(`${w}: choice #${i + 1} needs a name`); if (isObj(c)) { checkFx(c.fx, `${w} → ${n}`, rep); if (c.uses !== undefined && !specOk(c.uses)) rep.error(`${w} → ${n}: uses ${JSON.stringify(c.uses)} isn't a number spec`); if (c.recharge !== undefined && !RECHARGE.includes(c.recharge)) rep.error(`${w} → ${n}: recharge must be one of ${RECHARGE.join(', ')}`); if (c.training !== undefined && !trainOk(c.training)) rep.error(`${w} → ${n}: training must be a string of ${TRAINING_KEYS.join(', ')}`); if (c.hook && !hookOk(c.hook)) rep.warn(`${w} → ${n}: hook "${c.hook}" has no code (kept as text)`); if (c.rider !== undefined) checkRider(c.rider, `${w} → ${n}`, rep); } });
    }
    if (f.roll !== undefined && !diceOk(f.roll)) rep.error(`${w}: roll ${JSON.stringify(f.roll)} isn't dice`);
  }
  function checkFeatureList(list, where, rep, o) {
    if (!Array.isArray(list)) return rep.error(`${where}: features must be a list`);
    const seen = new Set();
    list.forEach((f, i) => { checkFeature(f, `${where} feature #${i + 1}`, rep, o); if (f && f.name) { const k = `${f.name}@${f.level || 0}`; if (seen.has(k)) rep.warn(`${where}: "${f.name}" listed twice at the same level`); seen.add(k); } });
  }

  // ---------- MECHANICS: a pack's own triggers, written as data ----------
  // A .json pack can't carry code, so it describes what happens: mechanics: { bloodFrenzy: { onHit: [step, ...] } }.
  // A feature (or a chosen option) names it with hook: 'bloodFrenzy'; a button runs its onUse with use: { run: 'bloodFrenzy' }.
  // A step is { if: {...}, cost: {...}, do: [...], else: [...] } or one action ({ damage: '1d6', type: 'fire' }).
  // The words are listed here and explained in docs/mechanics.md; an unknown word is an error, so a typo is reported.
  const M_EVENTS = ['onHit', 'onMiss', 'onRoll', 'onFail', 'onDamaged', 'onDropToZero', 'onInitiative', 'onTurnStart', 'onTurnEnd', 'onRest', 'onUse', 'onCast', 'onFeature'];
  const M_STEP = ['if', 'cost', 'do', 'else'], M_COST = ['res', 'n', 'reaction', 'once'];
  const M_ACTS = { damage: ['type', 'to'], heal: [], tempHp: [], spend: ['n'], restore: ['n'], save: ['dc', 'fail', 'pass', 'to'], condition: ['to', 'end'], switch: ['on'], set: ['to'], add: ['n', 'max'],
    say: [], exhaustion: [], reduce: [], bonus: [], reroll: [], minRoll: [], succeed: [], stayAt: [] };
  const flagsOf = h => (h.st.flags = h.st.flags || {});
  const targetIn = x => x.ctx.target || x.ctx.source || null;
  const M_IF = {
    // the weapon of the hit: one of its properties ('heavy', 'finesse', 'thrown'...) or a word of its name ('whip'); any one of a list
    weapon: (v, x) => { const w = x.ctx.wp || {}, props = [].concat((w.info || {}).props || []).map(q => String(q).toLowerCase()), name = String(w.name || '').toLowerCase();
      return [].concat(v).some(t => { t = String(t).toLowerCase(); return w[t] === true || props.some(q => q === t || q.startsWith(`${t} `)) || name.includes(t); }); },
    bonusAttack: (v, x) => !!x.ctx.bonusAttack === v,
    // onCast: the slot spent is at least this level (1: any slot, so not a cantrip or a free cast), the spell's school, the class it is cast as
    slot: (v, x) => ((x.cast || {}).slot || 0) >= v, school: (v, x) => [].concat(v).some(t => String(t).toLowerCase() === String((x.cast || {}).school || '').toLowerCase()),
    spellName: (v, x) => { const n = String((x.cast || {}).name || '').toLowerCase(); return [].concat(v).some(t => String(t).toLowerCase() === n); },   // onCast: one of these spells (Timekeeper's Chronomancy Savant list)
    spellClass: (v, x) => { const s = x.cast || {}; return [].concat(v).some(t => (s.cls ? s.cls === t : (s.classes || []).includes(t))); },
    // onFeature: which feature (or option) was used, and whether its switch was turned off
    feature: (v, x) => { const f = x.feat || {}; return [].concat(v).some(t => t === (f.u || {}).name || t === (f.opt || {}).name); }, ended: (v, x) => !!(x.feat || {}).off === v,
    melee: (v, x) => (x.ctx.melee !== undefined ? !!x.ctx.melee : !x.ctx.spell && !(x.ctx.wp || {}).ranged) === v,
    ranged: (v, x) => (!x.ctx.spell && !!(x.ctx.wp || {}).ranged) === v,
    spell: (v, x) => !!(x.ctx.spell || (x.s && x.s.o && x.s.o.spell)) === v, crit: (v, x) => !!x.ctx.crit === v, attack: (v, x) => !!x.ctx.attack === v,
    natural: (v, x) => (x.s && x.s.d20 !== undefined ? x.s.d20 : x.ctx.natural) >= v,
    on: (v, x) => [].concat(v).every(n => x.h.isOn(n)), off: (v, x) => [].concat(v).every(n => !x.h.isOn(n)),
    armed: (v, x) => !!(x.h.st.armed && x.h.st.armed[x.e.name]) === v,
    has: (v, x) => F().left(x.h, isObj(v) ? v.res : v) >= (isObj(v) ? v.n || 1 : 1),
    rest: (v, x) => [].concat(v).includes(x.kind), kind: (v, x) => !!x.s && [].concat(v).includes(x.s.kind),
    ability: (v, x) => !!x.s && !!x.s.o && [].concat(v).includes(x.s.o.ability), skill: (v, x) => !!x.s && !!x.s.o && [].concat(v).includes(x.s.o.skill),
    missBy: (v, x) => !!x.s && !!x.s.o && x.s.o.dc !== undefined && x.s.o.dc - x.s.total <= v,
    damageType: (v, x) => { const want = [].concat(v).map(t => String(t).toLowerCase()); return x.s && x.s.parts ? x.s.parts.some(q => q.amount > 0 && want.includes(q.type)) : want.includes(String((x.ctx.wp || {}).dmgType || '').toLowerCase()); },
    selfHas: (v, x) => [].concat(v).some(k => x.h.hasCond && x.h.hasCond(k)),   // you have one of these conditions
    hpBelow: (v, x) => x.h.hp() <= (v === 'half' ? x.h.maxHp() / 2 : v === 'max' ? x.h.maxHp() - 1 : v),
    targetType: (v, x) => [].concat(v).some(t => String((targetIn(x) || {}).type || '').toLowerCase().includes(String(t).toLowerCase())),
    targetHas: (v, x) => !!((targetIn(x) || {}).conditions || {})[v],
    flag: (v, x) => (isObj(v) ? Object.entries(v).every(([k, n]) => (+flagsOf(x.h)[k] || 0) >= n) : !!flagsOf(x.h)[v]),
    level: (v, x) => (x.dctx.level || 1) >= v, inCombat: (v, x) => !!(x.h.inCombat && x.h.inCombat()) === v,
    any: (v, x) => v.some(c => passes(c, x)), not: (v, x) => !passes(v, x)
  };
  const passes = (c, x) => Object.entries(c || {}).every(([k, v]) => M_IF[k](v, x));
  // A number: 3, 'PB', '1d6+LEVEL', 'WIS', 'HALFINT' (half the modifier, round up), '2d8+$stacks' ($name: a counter), 'DAMAGE' (the damage coming in), 'HALFHP' (half your HP maximum),
  // '1+3*LEVEL', or dice that grow with level ({ 3: '1d6', 5: '1d8' }). Dice are rolled.
  function amount(v, x, crit) {
    if (typeof v === 'number') return v;
    if (isObj(v)) v = F().dice(v, x.dctx);
    const s = F().dice(String(v).replace(/\bHALF(STR|DEX|CON|INT|WIS|CHA)\b/g, (_, a) => Math.ceil(Math.max(1, ((x.dctx || {}).mods || {})[a.toLowerCase()] || 0) / 2)).replace(/\$(\w+)/g, (_, k) => +flagsOf(x.h)[k] || 0).replace(/\bDAMAGE\b/g, (x.s && x.s.total) || 0).replace(/\bHALFHP\b/g, Math.floor(x.h.maxHp() / 2)).replace(/\bSLOT\b/g, (x.cast || {}).slot || 0), x.dctx)
      .replace(/\s+/g, '').replace(/(\d+)\*(\d+)/g, (_, a, b) => a * b);
    return /d\d/.test(s) ? x.h.roll(s, { crit: !!crit }).total : (s.match(/[+-]?\d+/g) || []).reduce((n, t) => n + parseInt(t, 10), 0);
  }
  const M_RUN = {
    damage(a, x) {
      const n = Math.max(0, amount(a.damage, x, x.ev === 'onHit' && x.ctx.crit)), type = String(a.type || (x.ctx.wp || {}).dmgType || '').toLowerCase(); if (!n) return;
      if (x.ev === 'onHit' && !a.to) return x.parts.push({ amount: n, type, text: `${n} ${type} (${x.label})` });   // goes with the hit's own damage
      (a.to === 'foes' ? x.h.foes() : [targetIn(x)]).filter(Boolean).forEach(t => x.h.dmg(t, n, type, x.label));
    },
    heal(a, x) { const n = amount(a.heal, x); x.h.heal(n); x.h.log(`${x.label}: regains ${n} HP.`); },
    tempHp(a, x) { const n = amount(a.tempHp, x); x.h.tempHp(n); x.h.log(`${x.label}: ${n} Temporary HP.`); },
    spend(a, x) { x.h.spend(a.spend, a.n === 'all' ? F().left(x.h, a.spend) : a.n === undefined ? 1 : amount(a.n, x)); },   // 'all': whatever is left
    restore(a, x) { const r = x.h.res(a.restore); if (r) x.h.restore(a.restore, a.n === 'all' || a.n === undefined ? r.used : amount(a.n, x)); },
    save(a, x) { const t = a.to === 'self' ? x.h.self : targetIn(x);   // to: 'self': your own save (a Dark Gift's drawback)
      if (!t) return; const dc = typeof a.dc === 'string' && /DAMAGE|PB|LEVEL/.test(a.dc) ? amount(a.dc, x) : F().dcOf(x.h, a.dc === undefined ? 'spell' : a.dc, x.ctx.wp);   // '5+DAMAGE': Strength of the Grave
      run(x.h.save(t, a.save, dc, x.label) ? a.pass : a.fail, x); },
    condition(a, x) { const t = a.to === 'self' ? x.h.self : targetIn(x); if (t) x.h.cond(t, a.condition, !a.end); },
    switch(a, x) { x.h.setOn(a.switch, a.on !== false); },
    set(a, x) { flagsOf(x.h)[a.set] = typeof a.to === 'boolean' ? a.to : amount(a.to === undefined ? 1 : a.to, x); },
    add(a, x) { const f = flagsOf(x.h), n = (+f[a.add] || 0) + amount(a.n === undefined ? 1 : a.n, x); f[a.add] = Math.max(0, a.max === undefined ? n : Math.min(n, amount(a.max, x))); },
    say(a, x) { x.h.log(String(a.say).replace(/\$(\w+)/g, (_, k) => +flagsOf(x.h)[k] || 0)); },
    exhaustion(a, x) { if (x.h.exhaust) x.h.exhaust(a.exhaustion === 'all' ? 'all' : amount(a.exhaustion, x)); },   // +1 or -1 level, 'all' gone
    reduce(a, x) { if (!x.s || !x.s.reduceBy) return; const was = x.s.total; if (a.reduce === 'half') x.s.scaleAll(q => q.amount / 2); else x.s.reduceBy(amount(a.reduce, x)); x.s.notes.push(`${x.label} -${was - x.s.total}`); },
    bonus(a, x) { if (!x.s || x.s.d20 === undefined) return; const n = amount(a.bonus, x); x.s.total += n; x.s.notes.push(`${x.label} ${n < 0 ? '' : '+'}${n}`); },
    reroll(a, x) { if (!x.s || x.s.d20 === undefined) return; const n = x.h.d20(); x.s.notes.push(`${x.label}: rerolled the ${x.s.d20} → ${n}`); if (a.reroll !== 'higher' || n > x.s.d20) x.s.d20 = n; },
    minRoll(a, x) { if (x.s && x.s.d20 < a.minRoll) { x.s.notes.push(`${x.label}: ${x.s.d20} counts as ${a.minRoll}`); x.s.d20 = a.minRoll; } },
    succeed(a, x) { if (!x.s || !x.s.o || x.s.o.dc === undefined) return; if (x.s.kind !== 'attack' || !x.s.hit()) x.s.total = Math.max(x.s.total, x.s.o.dc); x.s.notes.push(`${x.label}: succeeds instead`); },
    stayAt(a, x) { x.keep = Math.min(x.h.maxHp(), Math.max(1, amount(a.stayAt, x))); x.h.log(`${x.label}: stays up with ${x.keep} HP.`); }
  };
  function run(steps, x, path = '') {
    [].concat(steps || []).forEach((st, i) => {
      const id = `${path}${i}`;
      if (!M_STEP.some(k => st[k] !== undefined)) return M_RUN[Object.keys(st).find(k => M_RUN[k])](st, x);
      const c = st.cost || {}, n = c.n || 1, key = `m:${x.name}:${x.ev}:${id}`, turn = (x.h.st.turn = x.h.st.turn || {});
      const res = c.res === 'SELF' ? (x.e || {}).name : c.res;   // SELF: the uses of the feature that carries the hook (a species trait picked as any of its slots)
      const ok = passes(st.if, x) && (!res || F().left(x.h, res) >= n) && (!c.reaction || x.h.reactionFree()) && (c.once !== 'turn' || !turn[key]);
      if (!ok) return run(st.else, x, `${id}e`);
      if (res) x.h.spend(res, n); if (c.reaction) x.h.useReaction(); if (c.once === 'turn') turn[key] = true;
      if (st.if && st.if.armed && x.h.st.armed) delete x.h.st.armed[x.e.name];
      run(st.do, x, `${id}.`);
    });
  }
  // The engine calls handlers as (h, a, b, e): what a and b are depends on the event (engine/features.js, HOOK CODE FROM PACKS).
  function compileMechanic(name, def) {
    const out = {};
    Object.entries(def).forEach(([ev, steps]) => {
      out[ev] = (h, a, b, e) => {
        const x = { h, name, ev, ctx: {}, s: null, parts: null, kind: null, keep: 0 };
        if (ev === 'onHit' || ev === 'onMiss') { x.ctx = a || {}; x.parts = b || []; }
        else if (ev === 'onRoll' || ev === 'onFail') x.s = a;
        else if (ev === 'onDamaged') { x.s = a; x.ctx = b || {}; }
        else if (ev === 'onDropToZero') { x.ctx = a || {}; x.s = { total: (a || {}).damage || 0 }; }   // DAMAGE: the hit that dropped you
        else if (ev === 'onRest') x.kind = a;
        else if (ev === 'onCast') x.cast = a || {};
        else if (ev === 'onFeature') { x.feat = a || {}; x.ctx = { target: (a.env || {}).target }; }
        else if (ev === 'onUse') { e = a.u; x.ctx = { target: (a.env || {}).target }; }
        x.e = e || { name }; x.label = x.e.name || name; x.dctx = x.e.ctx || h.p.ctx || {};
        run(steps, x);
        return x.keep;
      };
    });
    return out;
  }
  function checkSteps(steps, w, rep) {
    if (!Array.isArray(steps)) return rep.error(`${w}: must be a list of steps`);
    steps.forEach((st, i) => {
      const at = `${w} step #${i + 1}`;
      if (!isObj(st)) return rep.error(`${at}: must be an object`);
      if (M_STEP.some(k => st[k] !== undefined)) {
        Object.keys(st).forEach(k => { if (!M_STEP.includes(k)) rep.error(`${at}: "${k}" doesn't go beside if/cost/do/else; put actions inside do`); });
        const chk = c => Object.entries(c).forEach(([k, v]) => { if (!M_IF[k]) rep.error(`${at}: unknown condition "${k}" (conditions: ${Object.keys(M_IF).join(', ')})`); else if (k === 'any') (Array.isArray(v) ? v : [null]).forEach(q => (isObj(q) ? chk(q) : rep.error(`${at}: any must be a list of conditions`))); else if (k === 'not') (isObj(v) ? chk(v) : rep.error(`${at}: not must be a condition`)); });
        if (st.if !== undefined) (isObj(st.if) ? chk(st.if) : rep.error(`${at}: if must be an object of conditions`));
        if (st.cost !== undefined) { if (!isObj(st.cost)) rep.error(`${at}: cost must be { res, n, reaction, once: 'turn' }`); else Object.keys(st.cost).forEach(k => { if (!M_COST.includes(k)) rep.error(`${at}: unknown cost "${k}" (costs: ${M_COST.join(', ')})`); }); }
        if (st.do === undefined) rep.error(`${at}: needs do (a list of actions)`); else checkSteps([].concat(st.do), at, rep);
        if (st.else !== undefined) checkSteps([].concat(st.else), `${at} else`, rep);
        return;
      }
      const act = Object.keys(st).filter(k => M_ACTS[k]);
      if (act.length !== 1) return rep.error(`${at}: needs one action (actions: ${Object.keys(M_ACTS).join(', ')})`);
      Object.keys(st).forEach(k => { if (k !== act[0] && !M_ACTS[act[0]].includes(k)) rep.error(`${at}: "${k}" doesn't go with ${act[0]}${M_ACTS[act[0]].length ? ` (it takes: ${M_ACTS[act[0]].join(', ')})` : ''}`); });
      if (st.type !== undefined && !DAMAGE.includes(String(st.type).toLowerCase())) rep.error(`${at}: type "${st.type}" isn't a damage type`);
      if (act[0] === 'save') { if (!ABILS.includes(st.save)) rep.error(`${at}: save must be an ability (str, dex...)`); ['fail', 'pass'].forEach(k => { if (st[k] !== undefined) checkSteps([].concat(st[k]), `${at} ${k}`, rep); }); }
    });
  }
  // ---------- SUMMONED CREATURES: a stat block that depends on who summons it ----------
  // A pack monster can carry summoned: { ac, hp, multiattack, toHit, dc, level: 'Ranger', damage: { 'Rend': ['1d8+{4+SLOT}'] } }.
  // Values are sums with SLOT (the spell slot's level), ATK and DC (the summoner's spell attack bonus and save DC), MOD (their
  // spellcasting modifier), PB and LEVEL (their level; with level: 'Ranger', their level in that class). In damage dice the sum goes in { }.
  const SUMMON_VARS = ['SLOT', 'ATK', 'DC', 'MOD', 'PB', 'LEVEL'];
  function sumOf(expr, vars) {
    const s = String(expr).replace(/[A-Z]+/g, k => (SUMMON_VARS.includes(k) ? `(${+vars[k] || 0})` : '?'));
    if (!/^[\d\s+\-*/().]+$/.test(s)) throw new Error(`"${expr}" isn't a sum of numbers and ${SUMMON_VARS.join(', ')}`);   // digits and + - * / ( ) only, so nothing but arithmetic runs
    return Math.floor(Function(`"use strict"; return (${s});`)());
  }
  const diceOf = (t, vars) => String(t).replace(/\{([^}]*)\}/g, (_, e) => sumOf(e, vars)).replace(/\+\s*-/g, '-').replace(/\s+/g, '');
  // The stat block as this summoner makes it (the pack's own entry is left alone).
  function summoned(M, vars) {
    const r = M && M.summoned; if (!r) return M;
    const out = JSON.parse(JSON.stringify(M)), n = k => Math.max(1, sumOf(r[k], vars));
    if (r.ac !== undefined) out.ac = n('ac'); if (r.hp !== undefined) out.hp = n('hp'); if (r.multiattack !== undefined) out.multi = Math.max(1, sumOf(r.multiattack, vars));
    out.pb = vars.PB || out.pb;
    MON_LISTS.forEach(k => (out[k] || []).forEach(a => {
      if (a.toHit !== undefined && r.toHit !== undefined) a.toHit = sumOf(r.toHit, vars);
      if (a.save && r.dc !== undefined) a.save.dc = sumOf(r.dc, vars);
      ((r.damage || {})[a.name] || []).forEach((t, i) => { if (a.damage && a.damage[i]) a.damage[i].dice = diceOf(t, vars); });
    }));
    return out;
  }
  function checkSummoned(r, d, rep) {
    if (!isObj(r)) return rep.error('monster: summoned must be an object ({ ac, hp, multiattack, toHit, dc, level, damage })');
    const one = Object.fromEntries(SUMMON_VARS.map(k => [k, 9])), names = MON_LISTS.flatMap(k => (Array.isArray(d[k]) ? d[k] : []).map(a => a && a.name));
    Object.entries(r).forEach(([k, v]) => {
      try {
        if (['ac', 'hp', 'multiattack', 'toHit', 'dc'].includes(k)) sumOf(v, one);
        else if (k === 'damage' && isObj(v)) Object.entries(v).forEach(([a, ts]) => { if (!names.includes(a)) rep.error(`monster: summoned.damage names "${a}", which isn't one of its actions`); else if (!Array.isArray(ts) || !ts.every(t => diceOk(diceOf(t, one)))) rep.error(`monster: summoned.damage for "${a}" must be a list of dice, one per damage part ('1d8+{3+SLOT}')`); });
        else if (k !== 'level' || typeof v !== 'string') rep.error(`monster: summoned.${k} isn't known (ac, hp, multiattack, toHit, dc, level, damage)`);
      } catch (e) { rep.error(`monster: summoned.${k}: ${e.message}`); }
    });
  }
  const EVENTS = ['attackMods', 'defenseMods', 'onHit', 'onMiss', 'onRoll', 'onFail', 'onDamaged', 'onDropToZero', 'onInitiative', 'onTurnStart', 'onTurnEnd', 'onRest', 'onCast', 'condImmune', 'onUse', 'canUse', 'onFeature', 'weapon',
    'derive', 'onSneak', 'onCunning', 'before', 'after', 'unpaid', 'canArm', 'asks'];
  const preparedBy = {};     // pack name -> subclasses whose always-prepared spells it listed
  const bgPack = {};         // background name -> the pack that added it
  const SKILL_KEYS = ['athletics', 'acrobatics', 'sleight', 'stealth', 'arcana', 'history', 'investigation', 'nature', 'religion', 'animal', 'insight', 'medicine', 'perception', 'survival', 'deception', 'intimidation', 'performance', 'persuasion'];   // js/data.js SKILLS
  const TYPES = {
    mechanics: {
      label: 'mechanic',
      check(name, d, rep) {
        if (HOOKS.includes(name)) return rep.error(`mechanic: "${name}" is programmed by the rules; give yours another name`);
        if (!Object.keys(d).length) return rep.error(`mechanic: needs at least one event (events: ${M_EVENTS.join(', ')})`);
        Object.entries(d).forEach(([ev, steps]) => { if (!M_EVENTS.includes(ev)) rep.error(`mechanic: "${ev}" isn't an event (events: ${M_EVENTS.join(', ')})`); else checkSteps(steps, ev, rep); });
      },
      add(name, d, pack) { if (!F().addHooks({ [name]: compileMechanic(name, d) }, { source: pack.name }).length) throw new Error('another pack already uses this mechanic name'); }
    },
    hooks: {
      label: 'hook',
      check(name, d, rep) {
        if (HOOKS.includes(name)) return rep.error(`hook: "${name}" is programmed by the rules; a pack can't replace it`);
        const fns = Object.entries(d);
        if (!fns.length || !fns.every(([, v]) => typeof v === 'function')) return rep.error('hook: must be an object of functions ({ onHit(h, ctx, parts) {...} }). Only .js packs can carry code; a .json pack describes its triggers in a mechanics section (docs/mechanics.md).');
        fns.forEach(([k]) => { if (!EVENTS.includes(k)) rep.warn(`hook: "${k}" isn't an event the rules call (events: ${EVENTS.join(', ')})`); });
      },
      add(name, d, pack) { if (!F().addHooks({ [name]: d }, { source: pack.name }).length) throw new Error('another pack already programs this hook'); }
    },
    feats: {
      label: 'feat',
      check(name, d, rep) {
        checkFeature(Object.assign({ name }, d), 'feat', rep);
        if (!FEAT_CATS.includes(d.cat)) rep.error(`feat: cat must be one of ${FEAT_CATS.join(', ')}`);
        if (d.level !== undefined && !(Number.isInteger(d.level) && d.level >= 1 && d.level <= 20)) rep.error('feat: level must be 1-20');
        if (d.asi !== undefined) {
          const a = d.asi;
          if (!isObj(a) || !(a.any || (Array.isArray(a.options) && a.options.length && a.options.every(x => ABILS.includes(x))))) rep.error('feat: asi needs any: true or options: [abilities]');
          else if (!(Number.isInteger(a.amount || 1) && (a.max === undefined || Number.isInteger(a.max)))) rep.error('feat: asi amount/max must be whole numbers');
        }
        if (d.prereq !== undefined && !isObj(d.prereq)) rep.error("feat: prereq must be an object ({ any: { str: 13 } }, { caster: true }, { species: 'Dwarf' }, { feat: 'Another Feat' }, { armor: 'medium' })");
        if (d.prereq && d.prereq.any && !Object.entries(d.prereq.any).every(([k, v]) => ABILS.includes(k) && Number.isInteger(v))) rep.error('feat: prereq.any must map abilities to scores');
        if (d.prereq && d.prereq.armor !== undefined && !['light', 'medium', 'heavy', 'shield'].includes(d.prereq.armor)) rep.error('feat: prereq.armor must be light, medium, heavy or shield (the training needed)');
        ['species', 'feat'].forEach(k => { const v = d.prereq && d.prereq[k]; if (v !== undefined && !(typeof v === 'string' ? v.trim() : Array.isArray(v) && v.length && v.every(x => typeof x === 'string' && x.trim()))) rep.error(`feat: prereq.${k} must be a name or a list of names (any one of them)`); });
        if (F().FEATS[name] && !F().FEATS[name].pack) rep.error(`feat: "${name}" is an SRD feat; a pack can't replace it`);
      },
      add(name, d, pack) { F().addFeats({ [name]: d }, { source: pack.name }); }
    },
    subclasses: {
      label: 'subclass',
      check(name, d, rep) {
        if (!d.cls) return rep.error('subclass: needs cls (the class it belongs to)');
        if (!(F().CLASSES[d.cls] || pending.classes[d.cls])) rep.error(`subclass: class "${d.cls}" isn't loaded`);
        if (F().SUBCLASSES[name] && !F().SUBCLASSES[name].pack) rep.error(`subclass: "${name}" is an SRD subclass; a pack can't replace it`);
        if (d.caster && !(d.caster.type === 'third' && ABILS.includes(d.caster.ability))) rep.error("subclass: caster must be { type: 'third', ability } (a one-third caster; list: the class whose spells it casts)");
        checkFeatureList(d.features, 'subclass', rep, { level: true });
      },
      add(name, d, pack) {
        F().SUBCLASSES[name] = Object.assign({ cls: d.cls, features: d.features.map(f => Object.assign({}, f)), pack: pack.name, text: d.text || '' }, d.caster ? { caster: d.caster } : {}, d.spellSchools ? { spellSchools: d.spellSchools } : {}, d.desc ? { desc: d.desc } : {});
        // Always-prepared spells (feature.spells = {3: [...], 5: [...]}) go where the builder reads them
        const sp = {}; d.features.forEach(f => Object.entries(f.spells || {}).forEach(([lv, names]) => { sp[lv] = (sp[lv] || []).concat(names); }));
        if (Object.keys(sp).length) { E.ALWAYS_PREPARED = E.ALWAYS_PREPARED || {}; if (!E.ALWAYS_PREPARED[name]) { E.ALWAYS_PREPARED[name] = sp; (preparedBy[pack.name] = preparedBy[pack.name] || []).push(name); } }
        const CL = G('CLASSES');
        if (CL && CL[d.cls]) { CL[d.cls].subclasses = CL[d.cls].subclasses || []; if (!CL[d.cls].subclasses.includes(name)) CL[d.cls].subclasses.push(name); }
      }
    },
    classes: {
      label: 'class',
      check(name, d, rep) {
        if (F().CLASSES[name] && !(G('CLASSES') || {})[name]?.pack) rep.error(`class: "${name}" is an SRD class; a pack can't replace it`);
        if (![6, 8, 10, 12].includes(d.hitDie)) rep.error('class: hitDie must be 6, 8, 10 or 12');
        // sidekick: a creature can take levels in this class (Add sidekick). true, or the pack's own rule for who can:
        // { maxCR: '1/2', speaks: true (it must speak a language), text: 'shown in the picker' }. The saves come from a feature's choice, so none or one is fine.
        if (d.sidekick !== undefined && d.sidekick !== true && !(isObj(d.sidekick) && (d.sidekick.maxCR === undefined || CR_OK(d.sidekick.maxCR)))) rep.error("class: sidekick must be true or { maxCR: '1/2', speaks: true, text }");
        if (!Array.isArray(d.saves) || (d.sidekick ? d.saves.length > 2 : d.saves.length !== 2) || !d.saves.every(a => ABILS.includes(a))) rep.error(d.sidekick ? 'class: saves must be up to two abilities' : 'class: saves must be two abilities');
        if (d.caster && !(['full', 'half', 'pact'].includes(d.caster.type) && ABILS.includes(d.caster.ability))) rep.error("class: caster must be null or { type: 'full'|'half'|'pact', ability }");
        // optional tables of a class's own: slots by class level, cantrips [count, +1 at, +1 at], spells known by level, ASI levels, spell lists
        if (d.caster && d.caster.slots !== undefined && !(Array.isArray(d.caster.slots) && d.caster.slots.length === 20 && d.caster.slots.every(r => Array.isArray(r) && r.every(n => Number.isInteger(n) && n >= 0)))) rep.error('class: caster.slots must be 20 rows of slot counts');
        if (d.cantrips !== undefined && !(Array.isArray(d.cantrips) && d.cantrips.length === 3 && d.cantrips.every(Number.isInteger))) rep.error('class: cantrips must be [count, level for +1, level for +1]');
        if (d.known !== undefined && !(Array.isArray(d.known) && d.known.length === 20 && d.known.every(Number.isInteger))) rep.error('class: known must be 20 counts');
        if (d.asi !== undefined && !(Array.isArray(d.asi) && d.asi.every(n => Number.isInteger(n) && n >= 1 && n <= 20))) rep.error('class: asi must be a list of levels');
        if (d.spellLists !== undefined && !(Array.isArray(d.spellLists) && d.spellLists.length && d.spellLists.every(x => typeof x === 'string'))) rep.error('class: spellLists must name the classes whose spells it casts');
        if (d.training !== undefined && !(Array.isArray(d.training) && d.training.length === 3 && d.training.every(x => trainOk(x)))) rep.error(`class: training must be three strings [weapons, armor, multiclass] of ${TRAINING_KEYS.join(', ')}`);
        if (d.skillChoices && !(Number.isInteger(d.skillChoices.count) && Array.isArray(d.skillChoices.options))) rep.error('class: skillChoices must be { count, options: [skill keys] }');
        const SK = G('SKILLS'); if (SK && d.skillChoices && Array.isArray(d.skillChoices.options)) d.skillChoices.options.forEach(s => { if (!SK[s]) rep.warn(`class: unknown skill key "${s}"`); });
        if (d.kits !== undefined && !(Array.isArray(d.kits) && d.kits.length && d.kits.every(kitOk))) rep.error('class: kits must be a list of { items: [[quantity, name], ...], gp: number } (starting equipment A, B, ...)');
        checkFeatureList(d.features, 'class', rep, { level: true });
      },
      add(name, d, pack) {
        F().CLASSES[name] = d.features.map(f => Object.assign({}, f));
        F().PACK_CLASSES[name] = { caster: d.caster || null, training: d.training || null };
        const CL = G('CLASSES');
        if (CL) CL[name] = { hitDie: d.hitDie, saves: d.saves.slice(), caster: d.caster || null, skillChoices: d.skillChoices || { count: 2, options: [] },
          startWeapon: d.startWeapon || null, subclasses: (CL[name] && CL[name].subclasses) || [], features: d.features.map(f => Object.assign({}, f)), pack: pack.name };
        if (CL) ['sidekick', 'asi', 'cantrips', 'known', 'spellLists', 'spellSchools', 'desc', 'icon'].forEach(k => { if (d[k] !== undefined) CL[name][k] = d[k]; });
        if (CL && d.kits) CL[name].kits = d.kits.map(k => ({ items: k.items.map(x => x.slice()), gp: k.gp }));   // the character creator's starting equipment (js/builder.js)
      }
    },
    species: {
      label: 'species',
      check(name, d, rep) {
        if (F().SPECIES[name] && !F().SPECIES[name].pack) rep.error(`species: "${name}" is an SRD species; a pack can't replace it`);
        if (d.speed !== undefined && !Number.isInteger(d.speed)) rep.error('species: speed must be a number of feet (30)');
        checkFeatureList(d.traits || [], 'species', rep, {});
        const sc = d.skillChoice;
        if (sc !== undefined) {
          if (!(isObj(sc) && Number.isInteger(sc.count) && sc.count > 0 && (sc.options === 'all' || Array.isArray(sc.options)))) rep.error("species: skillChoice must be { count, options: [skill keys] or 'all', label }");
          else {
            if (Array.isArray(sc.options)) sc.options.forEach(k => { if (!SKILL_KEYS.includes(k)) rep.warn(`species: unknown skill key "${k}" in skillChoice`); });
            if (!sc.label) rep.warn('species: skillChoice has no label (it will show as "Skills")');
          }
        }
      },
      add(name, d, pack) {
        const traits = (d.traits || []).map(f => Object.assign({}, f)); traits.pack = pack.name;
        F().SPECIES[name] = traits;
        const SP = G('SPECIES');
        if (SP) SP[name] = { speed: `${d.speed || 30}ft`, size: d.size || 'Medium', senses: d.senses || '', traits: traits.map(t => `${t.name}: ${t.text}`).join(' '),
          trackers: traits.filter(t => t.uses !== undefined).map(t => ({ name: t.name, level: t.level, uses: t.uses, recharge: t.recharge || 'long', roll: t.roll, text: t.text })), pack: pack.name };
        if (SP && d.icon) SP[name].icon = String(d.icon);
        // species-level skill pick (the SRD shape: Elf Keen Senses); skipped when a trait of that name already asks for it
        const sc = d.skillChoice, label = sc && (sc.label || 'Skills');
        if (SP && sc && !traits.some(t => t.skillChoice && t.name === label))
          SP[name].skillChoice = { count: sc.count, options: sc.options === 'all' ? SKILL_KEYS.slice() : sc.options.filter(k => SKILL_KEYS.includes(k)), label };
      }
    },
    backgrounds: {
      label: 'background',
      check(name, d, rep) {
        const B = G('BACKGROUNDS');
        if ((B && B[name] && !B[name].pack) || (F().BG_FEATS && F().BG_FEATS[name] && !bgPack[name])) rep.error(`background: "${name}" is an SRD background; a pack can't replace it`);
        if (!(Array.isArray(d.abilities) && d.abilities.length === 3 && new Set(d.abilities).size === 3 && d.abilities.every(a => ABILS.includes(a)))) rep.error('background: abilities must list three different abilities (str, dex, con, int, wis, cha)');
        if (!(Array.isArray(d.skills) && d.skills.length === 2 && d.skills[0] !== d.skills[1] && d.skills.every(k => SKILL_KEYS.includes(k)))) rep.error(`background: skills must list two different skills (${SKILL_KEYS.join(', ')})`);
        if (typeof d.feat !== 'string' || !d.feat.trim()) rep.error('background: needs feat (its origin feat)');
        else if (F().featDef && !F().featDef(d.feat) && !(pending.feats || {})[String(d.feat).replace(/\s*\(.*$/, '')]) rep.warn(`background: the feat "${d.feat}" isn't loaded, so it will only be a note`);
        if (d.tool !== undefined && typeof d.tool !== 'string') rep.error('background: tool must be text');
        if (d.kit !== undefined && !kitOk(d.kit)) rep.error('background: kit must be { items: [[quantity, name], ...], gp: number }');
      },
      add(name, d, pack) {
        if (F().BG_FEATS) F().BG_FEATS[name] = d.feat;
        bgPack[name] = pack.name;
        const B = G('BACKGROUNDS');
        if (B) B[name] = { abilities: d.abilities.slice(), skills: d.skills.slice(), feat: d.feat, tool: d.tool || '', kit: d.kit ? { items: d.kit.items.map(x => x.slice()), gp: d.kit.gp } : null, pack: pack.name };
      }
    },
    spells: {
      label: 'spell',
      check(name, d, rep) {
        if (!(Number.isInteger(d.level) && d.level >= 0 && d.level <= 9)) rep.error('spell: level must be 0-9 (0 = cantrip)');
        if (d.school && !SCHOOLS.includes(d.school)) rep.warn(`spell: school "${d.school}" isn't one of the eight`);
        if (!Array.isArray(d.classes) || !d.classes.length) rep.error('spell: classes must list the classes that get it');
        if (typeof d.text !== 'string' || !d.text.trim()) rep.error('spell: needs text');
        if (d.save && !ABILS.includes(d.save)) rep.error('spell: save must be an ability (dex, wis...)');
        if (d.castTime && !['action', 'bonus', 'reaction', '1 minute', '10 minutes', '1 hour', '8 hours', '12 hours', '24 hours'].includes(d.castTime)) rep.warn(`spell: castTime "${d.castTime}" (action, bonus, reaction...)`);
        if (E.SPELLS && E.SPELLS[slug(name)] && !E.SPELLS[slug(name)].pack) rep.error(`spell: "${name}" is an SRD spell; a pack can't replace it`);
        [].concat(d.damage || []).forEach(x => { if (isObj(x) && !diceOk(x.dice)) rep.error(`spell: damage dice ${JSON.stringify(x.dice)}`); });
      },
      add(name, d, pack) { E.SPELLS = E.SPELLS || {}; E.SPELLS[slug(name)] = Object.assign({ name, castTime: 'action', concentration: false, ritual: false }, d, { slug: slug(name), pack: pack.name }); }
    },
    spellClasses: {   // { 'acid-arrow': ['Magus'] }: put spells already loaded (SRD or an earlier pack) on this pack's classes' lists
      label: 'spell list',
      check(name, d, rep) {
        if (!(Array.isArray(d) && d.length && d.every(x => typeof x === 'string' && x.trim()))) rep.error('spellClasses: each spell (by slug) lists the classes to add it for');
        else if (!(E.SPELLS || {})[name] && !Object.keys((pending.spells) || {}).some(n => slug(n) === name)) rep.warn(`spellClasses: no spell "${name}" is loaded`);
      },
      add(name, d) { const sp = (E.SPELLS || {})[name]; if (sp) sp.classes = [...new Set((sp.classes || []).concat(d))]; }
    },
    items: {
      label: 'magic item',
      check(id, d, rep) {
        if (!d.name) rep.error('item: needs a name');
        if (!ITEM_TYPES.includes(d.type)) rep.error(`item: type must be one of ${ITEM_TYPES.join(', ')}`);
        if (d.rarity && !RARITY.includes(String(d.rarity).toLowerCase())) rep.warn(`item: rarity "${d.rarity}"`);
        if (typeof d.text !== 'string' || !d.text.trim()) rep.error('item: needs text');
        if (d.bonus !== undefined && !(Number.isInteger(d.bonus) && d.bonus >= 0 && d.bonus <= 3)) rep.error('item: bonus must be 0-3 (+1, +2, +3 items)');
        if (d.mods !== undefined) { if (!isObj(d.mods)) rep.error('item: mods must be an object'); else Object.keys(d.mods).forEach(k => { if (!ITEM_MODS.includes(k)) rep.error(`item: unknown mod "${k}" (known: ${ITEM_MODS.join(', ')})`); }); }
        checkFx(d.fx, 'item', rep);
        if (d.charges !== undefined && !Number.isInteger(d.charges)) rep.error('item: charges must be a whole number');
        if (d.recharge !== undefined && !diceOk(d.recharge) && !ITEM_RECHARGE.includes(d.recharge)) rep.error('item: recharge must be dice ("1d6+1" at dawn) or dawn/long/short/never');
        if (d.spent !== undefined && !['d20', 'gone'].includes(d.spent)) rep.error("item: spent must be 'd20' (destroyed on a 1) or 'gone'");
        if (d.options !== undefined) {
          if (!Array.isArray(d.options)) rep.error('item: options must be a list');
          else d.options.forEach(o => {
            if (!isObj(o) || !o.name) return rep.error('item: each option needs a name');
            // without charges: at will (cost 0) or its own uses (recharge 'dawn', 'long' or 'short')
            if (d.charges && o.cost !== undefined && !(Number.isInteger(o.cost) && o.cost >= 0 && o.cost <= d.charges)) rep.error(`item: option "${o.name}" cost must be 0 (at will) to ${d.charges} charges`);
            if (o.uses !== undefined && !specOk(o.uses)) rep.error(`item: option "${o.name}" uses isn't a number spec`);
            if (o.recharge !== undefined && !ITEM_RECHARGE.includes(o.recharge)) rep.error(`item: option "${o.name}" recharge must be dawn, long or short`);
            if (o.cast !== undefined && typeof o.cast !== 'string') rep.error(`item: option "${o.name}" cast must be a spell name`);
            if (o.act !== undefined && !ACTS.includes(o.act)) rep.error(`item: option "${o.name}" act "${o.act}"`);
            if (o.use !== undefined && !isObj(o.use)) rep.error(`item: option "${o.name}" use must be an object`);
          });
        }
        [].concat((d.weapon && d.weapon.extraDamage) || []).forEach(x => { if (!isObj(x) || !diceOk(x.dice) || !(DAMAGE.includes(String(x.type || '').toLowerCase()) || x.type === 'weapon')) rep.error("item: weapon.extraDamage needs {dice, type} (type can be 'weapon': the weapon's own type)"); });
        if (d.weapon && d.weapon.dmgType !== undefined && !DAMAGE.includes(String(d.weapon.dmgType).toLowerCase())) rep.error(`item: weapon.dmgType "${d.weapon.dmgType}" isn't a damage type`);
        if (d.type === 'weapon' && d.weapon && d.weapon.base && F().weaponInfo && !F().weaponInfo(d.weapon.base)) rep.warn(`item: weapon.base "${d.weapon.base}" isn't a known weapon`);
        if (d.use !== undefined && !isObj(d.use)) rep.error('item: use must be { text, heal, tempHp, consumable, apply, self }');
        if (d.armor !== undefined && !(typeof d.armor === 'string' || (isObj(d.armor) && (d.armor.base === undefined || typeof d.armor.base === 'string')))) rep.error("item: armor must be the kind it is ('Plate Armor') or { base, quiet, dex }");
        if (d.training !== undefined && !trainOk(d.training)) rep.error(`item: training must be a string of ${TRAINING_KEYS.join(', ')}`);
        if (d.attuneBy !== undefined && d.attuneBy !== 'spellcaster' && !(Array.isArray(d.attuneBy) && d.attuneBy.every(x => typeof x === 'string'))) rep.error("item: attuneBy must be ['Class', ...] or 'spellcaster'");
        if (d.choices !== undefined) { if (!Array.isArray(d.choices) || !d.choices.every(c => isObj(c) && c.name)) rep.error('item: choices must be a list of { name, text, fx, mods }'); else d.choices.forEach(c => checkFx(c.fx, `item → ${c.name}`, rep)); }
        if (d.use && d.use.apply !== undefined && !isObj(d.use.apply)) rep.error('item: use.apply must be a feature use block');
        if (d.use && d.use.heal && !diceOk(d.use.heal)) rep.error(`item: use.heal ${JSON.stringify(d.use.heal)} isn't dice`);
        if (E.ITEMS && E.ITEMS[id] && !E.ITEMS[id].pack) rep.error(`item: "${id}" is an SRD item; a pack can't replace it`);
      },
      add(id, d, pack) { E.ITEMS = E.ITEMS || {}; E.ITEMS[id] = Object.assign({ id }, d, { pack: pack.name }); }
    },
    monsters: {
      label: 'monster',
      check(name, d, rep) {
        const s = slug(name);
        if (!s) return rep.error('monster: the name needs letters or digits');
        if (E.MONSTERS && E.MONSTERS[s] && !E.MONSTERS[s].pack) rep.error(`monster: "${s}" is an SRD monster; a pack can't replace it`);
        if (d.name !== undefined && (typeof d.name !== 'string' || !d.name.trim())) rep.error('monster: name must be text');
        // the names of the loaded monsters, listed once per pack: a scan of every monster for each new one made a big bundle slow to load
        if (!pending.monNames) { pending.monNames = new Map(); Object.entries(E.MONSTERS || {}).forEach(([k, m]) => { const n = String(m.name).toLowerCase(); pending.monNames.set(n, (pending.monNames.get(n) || []).concat(k)); }); }
        const twin = (pending.monNames.get(String(d.name || name).toLowerCase()) || []).find(k => k !== s);
        if (twin) rep.error(`monster: the monster "${twin}" already has the name "${d.name || name}"; the enemy list finds monsters by name`);
        if (!CR_OK(d.cr)) rep.error("monster: cr must be '0', '1/8', '1/4', '1/2' or 1-30");
        if (!(Number.isInteger(d.ac) && d.ac > 0)) rep.error('monster: ac must be a whole number');
        if (!(Number.isInteger(d.hp) && d.hp > 0)) rep.error('monster: hp must be a whole number above 0');
        if (d.hpDice !== undefined && !diceOk(d.hpDice)) rep.error(`monster: hpDice ${JSON.stringify(d.hpDice)} isn't dice`);
        if (!(isObj(d.abilities) && ABILS.every(a => Number.isInteger(d.abilities[a]) && d.abilities[a] >= 1 && d.abilities[a] <= 30))) rep.error('monster: abilities must give str, dex, con, int, wis and cha scores (1-30)');
        if (d.speed !== undefined && !(isObj(d.speed) && Object.values(d.speed).every(v => Number.isInteger(v) && v >= 0))) rep.error('monster: speed must be feet by kind ({ walk: 30, fly: 60 })');
        ['saves', 'skills'].forEach(k => { if (d[k] !== undefined && !(isObj(d[k]) && Object.values(d[k]).every(Number.isInteger))) rep.error(`monster: ${k} must map names to whole-number bonuses`); });
        ['resist', 'immune', 'vuln'].forEach(k => { if (d[k] !== undefined && !(Array.isArray(d[k]) && d[k].every(v => DAMAGE.includes(String(v).toLowerCase())))) rep.error(`monster: ${k} must be a list of damage types`); });
        if (d.conditionImmune !== undefined && !(Array.isArray(d.conditionImmune) && d.conditionImmune.every(v => typeof v === 'string'))) rep.error('monster: conditionImmune must be a list of conditions');
        if (d.summoned !== undefined) checkSummoned(d.summoned, d, rep);
        MON_LISTS.forEach(k => {
          if (d[k] === undefined) return;
          if (!Array.isArray(d[k])) return rep.error(`monster: ${k} must be a list`);
          d[k].forEach((a, i) => {
            const w = `monster: ${k} #${i + 1}${isObj(a) && a.name ? ` "${a.name}"` : ''}`;
            if (!isObj(a) || typeof a.name !== 'string' || !a.name.trim() || typeof a.text !== 'string' || !a.text.trim()) return rep.error(`${w} needs a name and text`);
            if (a.toHit !== undefined && !Number.isInteger(a.toHit)) rep.error(`${w}: toHit must be a whole number`);
            if (a.save !== undefined && !(isObj(a.save) && ABILS.includes(a.save.abil) && Number.isInteger(a.save.dc))) rep.error(`${w}: save must be { abil, dc }`);
            if (a.damage !== undefined && !(Array.isArray(a.damage) && a.damage.every(x => isObj(x) && diceOk(x.dice) && x.dice !== undefined && DAMAGE.includes(String(x.type || '').toLowerCase())))) rep.error(`${w}: damage must be a list of { dice, type }`);
            if (a.recharge !== undefined && !(Number.isInteger(a.recharge) && a.recharge >= 2 && a.recharge <= 6)) rep.error(`${w}: recharge must be 2-6 (5 means Recharge 5-6)`);
            if (a.toHit !== undefined && a.kind === undefined) rep.warn(`${w}: has toHit but no kind (melee or ranged); treated as melee`);
          });
        });
        if (!(d.actions || []).length) rep.warn('monster: no actions, so on its turn it can only move and Dodge');
      },
      add(name, d, pack) {
        const s = slug(name), R = E.rules || {}, m = v => Math.floor(((v || 10) - 10) / 2), cr = String(d.cr), copy = JSON.parse(JSON.stringify(d));
        MON_LISTS.forEach(k => (copy[k] || []).forEach(a => { if (a.toHit !== undefined && a.kind === undefined) a.kind = 'melee'; }));
        E.MONSTERS = E.MONSTERS || {};
        E.MONSTERS[s] = Object.assign({ name, size: 'Medium', type: '', alignment: '', speed: { walk: 30 }, senses: '', languages: '',
          initBonus: m(d.abilities.dex), passivePerception: 10 + ((d.skills || {}).perception ?? m(d.abilities.wis)),
          xp: (R.XP_BY_CR || {})[cr] || 0, pb: R.pbForCR ? R.pbForCR(cr) : 2, actions: [] }, copy, { cr, pack: pack.name });
      }
    }
  };
  // summons: which creatures a spell or a feature brings. { 'Find Steed': { monster: ['Otherworldly Steed (Fey)', ...] }, 'Primal Companion': { feature: true, monster: [...] } }
  // A spell (of any pack, or the SRD) opens these on cast; a feature gets a button in the Party list of whoever has it.
  TYPES.summons = {
    label: 'summon',
    check(name, d, rep) {
      if (!(Array.isArray(d.monster) && d.monster.length && d.monster.every(n => typeof n === 'string'))) return rep.error('summon: monster must be a list of creature names');
      const have = new Set(Object.values(E.MONSTERS || {}).map(m => m.name).concat(Object.entries(pending.monsters || {}).map(([k, m]) => (m && m.name) || k)));
      d.monster.forEach(n => { if (!have.has(n)) rep.warn(`summon: the creature "${n}" isn't loaded`); });
      if (d.slot !== undefined) { try { sumOf(d.slot, { SLOT: 0, LEVEL: 9 }); } catch (e) { rep.error(`summon: slot: ${e.message}`); } }
      if (d.choice !== undefined && typeof d.choice !== 'string') rep.error('summon: choice must name the feature whose pick sets the creature type');
      if (!d.feature && !(E.findSpell && E.findSpell(name)) && !(pending.spells || {})[name]) rep.warn(`summon: no spell "${name}" is loaded (for a feature, add feature: true)`);
    },
    add(name, d, pack) { E.SUMMONS = E.SUMMONS || {}; E.SUMMONS[name] = Object.assign({}, d, { pack: pack.name }); }
  };
  const ORDER = ['mechanics', 'hooks', 'classes', 'subclasses', 'species', 'feats', 'backgrounds', 'spells', 'spellClasses', 'items', 'monsters', 'summons'];
  // Sections that other engine files handle (C.section). LATER lists the ones whose file loads after
  // the packs (engine/setting.js: settings), so a pack's section waits for its handler instead of a warning.
  const EXTRA = {}, LATER = ['settings'], waiting = [];
  const slug = n => String(n).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let pending = { classes: {}, hooks: {}, feats: {} };

  // Checks a pack without loading it. Returns [{type, entry, level, message}].
  function validate(pack) {
    const out = [];
    if (!isObj(pack)) return [{ type: 'pack', entry: '', level: 'error', message: 'A pack must be an object.' }];
    if (!pack.id || !/^[a-z0-9][a-z0-9-]*$/.test(pack.id)) out.push({ type: 'pack', entry: '', level: 'error', message: 'id must be lowercase letters, digits and dashes (e.g. "phb-2024")' });
    if (!pack.name) out.push({ type: 'pack', entry: '', level: 'error', message: 'needs a name' });
    Object.keys(pack).forEach(k => { if (!['id', 'name', 'private', 'version', 'source', 'license', 'notes', 'needs', 'on'].includes(k) && !TYPES[k] && !EXTRA[k] && !LATER.includes(k)) out.push({ type: 'pack', entry: k, level: 'warning', message: `unknown section "${k}" (sections: ${ORDER.join(', ')})` }); });
    // needs: ['other-pack-id']: this pack builds on those, so it loads after them
    if (pack.needs !== undefined && !(Array.isArray(pack.needs) && pack.needs.every(n => typeof n === 'string'))) out.push({ type: 'pack', entry: 'needs', level: 'warning', message: 'needs must be a list of pack ids' });
    else (pack.needs || []).forEach(n => { if (!packs.some(p => p.id === n)) out.push({ type: 'pack', entry: 'needs', level: 'warning', message: `needs the pack "${n}", which isn't loaded` }); });
    // on: { hit(x) {...} }: code that joins a moment of the site (a pack's .js only)
    if (pack.on !== undefined) Object.entries(isObj(pack.on) ? pack.on : { on: 0 }).forEach(([ev, fn]) => { if (typeof fn !== 'function') out.push({ type: 'pack', entry: 'on', level: 'warning', message: `on.${ev} must be a function, so it goes in the pack's .js file` }); else if (!SITE_EVENTS.includes(ev)) out.push({ type: 'pack', entry: 'on', level: 'warning', message: `on.${ev} isn't a moment the site announces (moments: ${SITE_EVENTS.join(', ')})` }); });
    pending = { classes: Object.assign({}, pack.classes || {}), hooks: Object.assign({}, isObj(pack.hooks) ? pack.hooks : {}), mechanics: isObj(pack.mechanics) ? pack.mechanics : {}, feats: Object.assign({}, isObj(pack.feats) ? pack.feats : {}), spells: isObj(pack.spells) ? pack.spells : {}, monsters: isObj(pack.monsters) ? pack.monsters : {} };
    ORDER.forEach(type => {
      const sec = pack[type]; if (sec === undefined) return;
      if (!isObj(sec)) { out.push({ type, entry: '', level: 'error', message: `${type} must be an object keyed by name` }); return; }
      Object.entries(sec).forEach(([name, d]) => {
        const rep = { error: m => out.push({ type, entry: name, level: 'error', message: m }), warn: m => out.push({ type, entry: name, level: 'warning', message: m }) };
        if (!isObj(d) && type !== 'spellClasses') return rep.error('must be an object');   // spellClasses: a list
        try { TYPES[type].check(name, d, rep); } catch (e) { rep.error(`couldn't be checked: ${e.message}`); }
      });
    });
    pending = { classes: {}, hooks: {}, feats: {} };
    return out;
  }

  // Loads a pack: every entry that passes its check. Returns { id, counts, problems }.
  function register(pack, meta = {}) {
    if (!F()) throw new Error('Load engine/features.js before engine/content.js.');
    const problems = validate(pack);
    const bad = new Set(problems.filter(p => p.level === 'error').map(p => `${p.type}|${p.entry}`));
    const counts = {};
    if (bad.has('pack|')) { record(pack, problems, counts, meta); return { id: pack && pack.id, counts, problems }; }
    const prev = packs.find(p => p.id === pack.id);
    if (prev) unregister(pack.id);
    ORDER.forEach(type => {
      Object.entries(pack[type] || {}).forEach(([name, d]) => {
        if (bad.has(`${type}|${name}`)) return;
        const owner = ownerOf(type, name);
        if (owner && owner !== pack.name) { problems.push({ type, entry: name, level: 'error', message: `already loaded by the pack "${owner}"; give this one a different name` }); return; }
        try { TYPES[type].add(name, d, pack); counts[type] = (counts[type] || 0) + 1; }
        catch (e) { problems.push({ type, entry: name, level: 'error', message: `couldn't load: ${e.message}` }); }
      });
    });
    Object.keys(pack).filter(k => EXTRA[k] || LATER.includes(k)).forEach(k => { if (EXTRA[k]) addExtra(k, pack, counts, problems); else waiting.push({ k, pack }); });
    Object.entries(isObj(pack.on) ? pack.on : {}).forEach(([ev, fn]) => { if (typeof fn === 'function' && SITE_EVENTS.includes(ev)) { plugins.push({ ev, fn, id: pack.id, name: pack.name }); counts.code = (counts.code || 0) + 1; } });
    record(pack, problems, counts, meta);
    if (root.FX && root.FX.invalidate) root.FX.invalidate();
    return { id: pack.id, counts, problems };
  }
  // ---------- SITE MOMENTS: code packs add to the site, they never replace each other ----------
  // A pack's .js gives on: { hit(x) {...}, itemControls(x) {...} }. When the site reaches that moment it runs every pack's
  // handler in turn (packs in load order), and each adds its piece. x.data is that pack's own storage on the hero
  // (hero.packData[pack id]) and x.itemData(item) its storage on an inventory item, so two packs never share a name by accident.
  //   hit          x: { hero, weapon, item, target, crit, add(dice, type, label) }      extra damage on a hit (item: the inventory item the attack is named after)
  //   turnStart    x: { hero, say(text) }          rest   x: { hero, kind: 'short' | 'long', say(text) }
  //   status       x: { hero } -> [text, ...]   short lines shown on the Play page under the hero (a ward's HP, dice held)
  //   itemControls x: { hero, item, isWeapon } -> [{ label, value, options: [names] (none: a text box), set(v) }]   controls on an inventory item
  //   spells       x: { build, cls, sub, level, cantrips, spells } -> { notes: [text], problem: text }   the creator's Spells step: lines to show, and why it can't go on
  const SITE_EVENTS = ['hit', 'turnStart', 'rest', 'itemControls', 'status', 'spells'], plugins = [];
  const dataOf = (o, id) => { o.packData = o.packData || {}; return (o.packData[id] = o.packData[id] || {}); };
  // Returns [{ id, name, value }]: what each pack's handler gave back. A handler that throws is reported once and skipped.
  function emit(ev, x) {
    return plugins.filter(q => q.ev === ev).map(q => {
      try { return { id: q.id, name: q.name, value: q.fn(Object.assign({}, x, { data: x.hero ? dataOf(x.hero, q.id) : {}, itemData: it => dataOf(it, q.id) })) }; }
      catch (e) { note(q.id, 'code', ev, `its code failed at "${ev}": ${e.message}`); return { id: q.id, name: q.name, value: undefined }; }
    });
  }
  // A problem found while playing (a code error, two packs claiming the same thing): listed once in Content packs.
  function note(id, type, entry, message) { if (!allProblems.some(p => p.pack === id && p.message === message)) allProblems.push({ pack: id, type, entry, level: 'error', message }); }
  // A pack's code, from its .js file: SRDEngine.content.code('pack-id', { hooks: {...}, on: {...} }). The loader joins it to the pack's .json.
  const code = (id, def) => C.register(Object.assign({ id }, def));
  // Joins the packs read from .js files to the packs read from .json files: code with the id of a .json pack gives that pack
  // its hooks and on (the .json keeps the content); any other .js pack is a whole pack by itself. skip: ids to leave out.
  function joinCode(packs, codes, skip) {
    const joined = [];
    codes.forEach(c => { const into = c && packs.find(p => p && p.id === c.id);
      if (into) { ['hooks', 'on'].forEach(k => { if (isObj(c[k])) into[k] = Object.assign({}, into[k], c[k]); }); joined.push(c.id); }
      else if (!(c && (skip || []).includes(c.id))) packs.push(c); });
    return Object.assign(packs, { joined });
  }
  // Loads several packs whatever order they come in: a pack that builds on another (a subclass for its class, a background's
  // feat, a spell list, a mechanic a feature names) waits until what it needs is loaded. No load-order file is needed.
  const waitsOn = p => /isn't loaded|no spell "|has no code|isn't a hook with code/.test(p.message);
  function registerAll(list, meta) {
    let left = list.slice(); const out = [];
    while (left.length) {
      const ready = left.filter(p => !validate(p).some(waitsOn)), go = ready.length ? ready : left;   // nothing ready: load the rest as they are, with their problems reported
      go.forEach(p => out.push(register(p, meta))); left = left.filter(p => !go.includes(p));
    }
    return out;   // in the order they loaded
  }
  function record(pack, problems, counts, meta) {
    const id = (pack && pack.id) || '(no id)';
    for (let i = allProblems.length - 1; i >= 0; i--) if (allProblems[i].pack === id) allProblems.splice(i, 1);
    problems.forEach(p => allProblems.push(Object.assign({ pack: id }, p)));
    const i = packs.findIndex(p => p.id === id);
    const row = { id, name: (pack && pack.name) || id, private: !!(pack && pack.private), version: pack && pack.version, counts, problems: problems.length, from: meta.from || 'file', data: meta.keep ? pack : undefined };
    if (i >= 0) packs[i] = row; else packs.push(row);
    if (problems.length && root.console) console.warn(`Content pack "${id}": ${problems.length} problem(s)`, problems);
  }
  function addExtra(k, pack, counts, problems) {
    try { const r = EXTRA[k].add(pack[k], pack) || {}; counts[k] = r.count || 0; (r.problems || []).forEach(m => problems.push(Object.assign({ type: k, entry: '', level: 'error' }, typeof m === 'string' ? { message: m } : m))); }
    catch (e) { problems.push({ type: k, entry: '', level: 'error', message: `couldn't load: ${e.message}` }); }
  }
  // Another engine file adds a pack section: C.section('settings', { add(sectionData, pack) -> {count, problems}, remove(packId) }).
  // Packs that loaded before the handler existed are handed over now.
  function section(name, handler) {
    EXTRA[name] = handler;
    for (let i = 0; i < waiting.length; i++) {
      if (waiting[i].k !== name) continue;
      const { pack } = waiting.splice(i--, 1)[0]; const row = packs.find(p => p.id === pack.id); const problems = [];
      addExtra(name, pack, row ? row.counts : {}, problems);
      if (problems.length) { problems.forEach(p => allProblems.push(Object.assign({ pack: pack.id }, p))); if (row) row.problems += problems.length; if (root.console) console.warn(`Content pack "${pack.id}": ${problems.length} problem(s)`, problems); }
    }
  }
  // Takes a pack's entries back out (used when a pack is loaded again, or removed from the Rules Browser).
  function unregister(id) {
    for (let i = plugins.length - 1; i >= 0; i--) if (plugins[i].id === id) plugins.splice(i, 1);
    Object.values(EXTRA).forEach(h => { try { if (h.remove) h.remove(id); } catch (e) { /* ignore */ } });
    const f = F();
    if (f.removeHooks && packOf(id)) f.removeHooks(packOf(id));
    (preparedBy[packOf(id)] || []).forEach(n => { if (E.ALWAYS_PREPARED) delete E.ALWAYS_PREPARED[n]; }); delete preparedBy[packOf(id)];
    Object.keys(f.FEATS).forEach(n => { if (f.FEATS[n].pack && packOf(id) === f.FEATS[n].pack) delete f.FEATS[n]; });
    Object.keys(f.SUBCLASSES).forEach(n => { const s = f.SUBCLASSES[n]; if (s.pack && packOf(id) === s.pack) { delete f.SUBCLASSES[n]; const CL = G('CLASSES'); if (CL && CL[s.cls]) CL[s.cls].subclasses = (CL[s.cls].subclasses || []).filter(x => x !== n); } });
    const CL = G('CLASSES'); Object.keys(CL || {}).forEach(n => { if (CL[n].pack && packOf(id) === CL[n].pack) { delete CL[n]; delete f.CLASSES[n]; delete f.PACK_CLASSES[n]; } });
    Object.keys(f.SPECIES).forEach(n => { if (f.SPECIES[n].pack && packOf(id) === f.SPECIES[n].pack) { delete f.SPECIES[n]; const SP = G('SPECIES'); if (SP) delete SP[n]; } });
    Object.keys(bgPack).forEach(n => { if (bgPack[n] === packOf(id)) { delete bgPack[n]; if (f.BG_FEATS) delete f.BG_FEATS[n]; const B = G('BACKGROUNDS'); if (B && B[n] && B[n].pack) delete B[n]; } });
    Object.keys(E.SPELLS || {}).forEach(k => { if (E.SPELLS[k].pack && packOf(id) === E.SPELLS[k].pack) delete E.SPELLS[k]; });
    Object.keys(E.ITEMS || {}).forEach(k => { if (E.ITEMS[k].pack && packOf(id) === E.ITEMS[k].pack) delete E.ITEMS[k]; });
    Object.keys(E.SUMMONS || {}).forEach(k => { if (E.SUMMONS[k].pack === packOf(id)) delete E.SUMMONS[k]; });
    Object.keys(E.MONSTERS || {}).forEach(k => { if (E.MONSTERS[k].pack && packOf(id) === E.MONSTERS[k].pack) delete E.MONSTERS[k]; });
    if (f.PACKS) delete f.PACKS[packOf(id)];
    const i = packs.findIndex(p => p.id === id); if (i >= 0) packs.splice(i, 1);
  }
  const packOf = id => (packs.find(p => p.id === id) || {}).name;
  // Which pack an entry came from (undefined: SRD or not loaded)
  function ownerOf(type, name) {
    const f = F(), CL = G('CLASSES');
    if (type === 'spellClasses') return null;   // adds to lists, owns nothing
    const x = type === 'hooks' || type === 'mechanics' ? (f.HOOK_CODE || {})[name] : type === 'feats' ? f.FEATS[name] : type === 'subclasses' ? f.SUBCLASSES[name] : type === 'classes' ? CL && CL[name] : type === 'species' ? f.SPECIES[name]
      : type === 'backgrounds' ? (bgPack[name] ? { pack: bgPack[name] } : null)
      : type === 'summons' ? (E.SUMMONS || {})[name]
      : type === 'spells' ? (E.SPELLS || {})[slug(name)] : type === 'monsters' ? (E.MONSTERS || {})[slug(name)] : (E.ITEMS || {})[name];
    return x && x.pack;
  }

  // ---------- JSON packs imported in the browser (kept in localStorage) ----------
  const STORE = 'srd.contentPacks';
  // A broken value (not a list, or holes in it) reads as no packs rather than stopping the page.
  const stored = () => { try { const v = JSON.parse(root.localStorage.getItem(STORE) || '[]'); return Array.isArray(v) ? v.filter(isObj) : []; } catch (e) { return []; } };
  // Book packs (modules/private/..., solo/tables-private.js) are off unless switched on in the Rules Browser
  // (localStorage soloDndPacksOn = { all, [path]: true|false }). The SRD start: a browser that never ran the app starts
  // with them off; one that already has saves keeps them on (they hold the PHB subclasses and the campaign it plays).
  // ?packs=all in the page address turns every pack on for that page (the tests use it).
  const ON_KEY = 'soloDndPacksOn';
  const isPrivate = p => /(^|\/)private\/|tables-private\.js$/.test(String(p));
  function packsOn() {
    const ls = root.localStorage; if (!ls) return { all: true };
    let on = null; try { on = JSON.parse(ls.getItem(ON_KEY) || 'null'); } catch (e) { on = null; }
    if (!on || typeof on !== 'object' || Array.isArray(on)) {
      const used = ['soloDndParty', 'soloDndSave', 'soloDndCharacters', 'soloDndEngineGame'].some(k => ls.getItem(k) !== null);
      on = { all: used }; try { ls.setItem(ON_KEY, JSON.stringify(on)); } catch (e) {}
    }
    return on;
  }
  const clean = p => String(p).replace(/^\/+|^modules\//g, '');
  function enabled(p) {
    p = clean(p); if (!isPrivate(p)) return true;
    if (root.location && /[?&]packs=all\b/.test(root.location.search || '')) return true;
    const on = packsOn(); return p in on ? !!on[p] : !!on.all;
  }

  Object.assign(C, {

    summoned, sumOf, emit, note, code, joinCode, register, registerAll, unregister, section,
    enabled,
    packs: () => packs.map(p => Object.assign({}, p, { data: undefined })),
    problems: id => allProblems.filter(p => !id || p.pack === id),
  });

  // JSON packs you imported before
  if (root.localStorage && F()) stored().forEach(p => { try { register(p, { from: 'imported', keep: true }); } catch (e) { /* reported */ } });
})(typeof window !== 'undefined' ? window : globalThis);
