// =====================================================================
// SOLO-PLAY SYSTEMS: the "DM in a box" for solo D&D.
// Oracle (yes/no questions), random events, NPC reactions, quests,
// travel days, exploration rolls, dungeon/city/cavern generators,
// monster intentions + tactics (with Menace), fate rolls, a journal with
// threads, and the Dungeon Oracle method for playing published modules
// "unspoiled" (shuffled locations, mutated rooms, wandering monsters).
//
// Pure code: no page access, works in the browser and in Node.
// State is plain JSON (save it anywhere). Dice are seeded, so a saved game
// replays the same way. Table data comes from table packs registered on
// window.SoloTables (solo/tables-private.js holds the book tables, for a
// personal copy only). Without a pack, the small generic tables at the
// bottom of this file are used, so a shareable build still works.
//
//   const solo = SRDEngine.createSolo({ seed: 'my-campaign' });   // or { state }
//   solo.ask('Is the door locked?', 'likely')  -> { answer: 'Yes, but…', ... }
//   solo.roll('tsat1.dgn.room')                -> a table result with sub-rolls
//   solo.npc(), solo.quest(), solo.travelDay({ terrain: 'forest' }) ...
//   solo.on(fn)  // fn(entry) after each journal entry, for redrawing a screen
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  const VERSION = '1.0.0';

  // ------------------------------------------------------------------
  // Dice (uses the engine's seeded RNG when it is loaded, else its own)
  // ------------------------------------------------------------------
  function makeRng(seed) {
    if (E.createRng) return E.createRng(seed);
    let s = typeof seed === 'number' ? seed >>> 0 : [...String(seed ?? Date.now())].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
    const r = { next() { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
      die(n) { return Math.floor(r.next() * n) + 1; }, getState() { return s; }, setState(v) { s = v >>> 0; } };
    return r;
  }
  function rollExpr(rng, expr) {
    if (E.dice) return E.dice.roll(rng, expr);
    let total = 0; const bits = [];
    String(expr).replace(/\s+/g, '').split(/(?=[+-])/).forEach(p => {
      const sign = p[0] === '-' ? -1 : 1; p = p.replace(/^[+-]/, '');
      const m = p.match(/^(\d*)d(\d+)$/);
      if (m) { const rs = []; for (let i = 0; i < (+m[1] || 1); i++) rs.push(rng.die(+m[2])); total += sign * rs.reduce((a, b) => a + b, 0); bits.push(`${m[1] || 1}d${m[2]}[${rs}]`); }
      else if (p) { total += sign * +p; bits.push(p); }
    });
    return { total, text: bits.join('+') };
  }

  // ------------------------------------------------------------------
  // Table packs
  // ------------------------------------------------------------------
  const registry = () => (root.SoloTables && root.SoloTables.packs) || {};
  function allTables() {
    const out = Object.assign({}, GENERIC.tables);
    Object.values(registry()).forEach(p => Object.assign(out, p.tables || {}));
    return out;
  }
  function allOracles() {
    const out = Object.assign({}, GENERIC.oracles);
    Object.values(registry()).forEach(p => Object.assign(out, p.oracles || {}));
    return out;
  }
  const hasPrivate = () => Object.values(registry()).some(p => p.private);

  const LIKELIHOOD = [
    ['impossible', 'Impossible'], ['highly_unlikely', 'Highly unlikely'], ['unlikely', 'Unlikely'], ['possible', 'Possible'],
    ['likely', 'Likely'], ['highly_likely', 'Highly likely'], ['certain', 'A certainty']
  ];
  // Yes/Maybe/No odds of an oracle at a d20 modifier, and the likelihoods labelled with the chosen oracle's Yes odds
  function oddsFor(orc, mod) {
    let y = 0, m = 0;
    for (let r = 1; r <= 20; r++) { const t = r + mod; const res = (orc.results.find(x => x[0] <= t && t <= x[1]) || orc.results[orc.results.length - 1])[2]; if (/^Yes/.test(res)) y++; else if (/^Maybe/i.test(res)) m++; }
    return { yes: y * 5, maybe: m * 5, no: 100 - (y + m) * 5 };
  }
  function likeLabels(key) {
    const all = allOracles(); const orc = all[key] || all.tsat2 || all.generic;
    return LIKELIHOOD.map(([k, l]) => [k, `${l} · ${oddsFor(orc, orc.mods[k] ?? 0).yes}% yes`]);
  }
  const tierOf = level => level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  const SKILL_ABILITY = { athletics: 'str', acrobatics: 'dex', 'sleight of hand': 'dex', stealth: 'dex', arcana: 'int', history: 'int', investigation: 'int', nature: 'int', religion: 'int',
    'animal handling': 'wis', insight: 'wis', medicine: 'wis', perception: 'wis', survival: 'wis', deception: 'cha', intimidation: 'cha', performance: 'cha', persuasion: 'cha' };
  const ABIL = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha', str: 'str', dex: 'dex', con: 'con', int: 'int', wis: 'wis', cha: 'cha' };

  // Places that environment words point to, for encounter building (my own picks from the SRD).
  const ENV_MONSTERS = {
    forest: ['wolf', 'dire-wolf', 'brown-bear', 'black-bear', 'boar', 'giant-boar', 'giant-spider', 'ettercap', 'owlbear', 'dryad', 'satyr', 'sprite', 'green-hag', 'goblin-minion', 'goblin-warrior', 'goblin-boss', 'bugbear-warrior', 'bugbear-stalker', 'worg', 'bandit', 'bandit-captain', 'scout', 'awakened-tree', 'awakened-shrub', 'shambling-mound', 'treant', 'panther', 'tiger', 'giant-wasp', 'werewolf', 'wereboar', 'green-dragon-wyrmling', 'young-green-dragon', 'centaur-trooper', 'blink-dog', 'will-o-wisp', 'giant-owl', 'elk'],
    grassland: ['wolf', 'hyena', 'giant-hyena', 'gnoll-warrior', 'lion', 'jackal', 'boar', 'axe-beak', 'hippogriff', 'griffon', 'bandit', 'bandit-captain', 'warrior-infantry', 'warrior-veteran', 'centaur-trooper', 'elephant', 'rhinoceros', 'ankheg', 'bulette', 'giant-wasp', 'hobgoblin-warrior', 'hobgoblin-captain', 'goblin-warrior', 'cockatrice', 'gold-dragon-wyrmling', 'wereboar', 'scout', 'knight'],
    hills: ['wolf', 'worg', 'ogre', 'hill-giant', 'ettin', 'goblin-warrior', 'goblin-boss', 'hobgoblin-warrior', 'hobgoblin-captain', 'bugbear-warrior', 'giant-goat', 'griffon', 'hippogriff', 'manticore', 'perytons', 'orc', 'berserker', 'bandit', 'bandit-captain', 'harpy', 'wyvern', 'red-dragon-wyrmling', 'copper-dragon-wyrmling', 'werewolf', 'giant-eagle', 'stone-giant', 'troll'],
    mountain: ['giant-goat', 'giant-eagle', 'griffon', 'manticore', 'harpy', 'wyvern', 'stone-giant', 'frost-giant', 'cloud-giant', 'storm-giant', 'ogre', 'troll', 'ettin', 'chimera', 'roc', 'gargoyle', 'red-dragon-wyrmling', 'young-red-dragon', 'silver-dragon-wyrmling', 'air-elemental', 'earth-elemental', 'berserker', 'hobgoblin-captain', 'basilisk'],
    arctic: ['polar-bear', 'winter-wolf', 'ice-mephit', 'yeti', 'frost-giant', 'mammoth', 'saber-toothed-tiger', 'white-dragon-wyrmling', 'young-white-dragon', 'remorhaz', 'berserker', 'scout', 'ice-devil', 'giant-owl', 'wolf', 'dire-wolf', 'troll'],
    desert: ['jackal', 'hyena', 'giant-hyena', 'giant-scorpion', 'scorpion', 'camel', 'vulture', 'giant-vulture', 'gnoll-warrior', 'bandit', 'bandit-captain', 'mummy', 'mummy-lord', 'lamia', 'blue-dragon-wyrmling', 'young-blue-dragon', 'brass-dragon-wyrmling', 'dust-mephit', 'air-elemental', 'fire-elemental', 'sphinx-of-wonder', 'purple-worm', 'giant-lizard', 'constrictor-snake', 'venomous-snake', 'cultist', 'cultist-fanatic'],
    swamp: ['crocodile', 'giant-crocodile', 'giant-frog', 'giant-toad', 'lizard', 'giant-lizard', 'venomous-snake', 'giant-venomous-snake', 'constrictor-snake', 'swarm-of-insects', 'stirge', 'shambling-mound', 'black-dragon-wyrmling', 'young-black-dragon', 'green-hag', 'will-o-wisp', 'ghoul', 'zombie', 'ogre-zombie', 'troll', 'hydra', 'bullywug', 'swarm-of-venomous-snakes', 'violet-fungus'],
    coastal: ['giant-crab', 'crab', 'merfolk-skirmisher', 'merrow', 'sahuagin-warrior', 'sea-hag', 'harpy', 'pirate', 'pirate-captain', 'bandit', 'giant-eagle', 'pteranodon', 'plesiosaurus', 'reef-shark', 'bronze-dragon-wyrmling', 'water-elemental', 'giant-octopus', 'griffon'],
    underdark: ['grimlock', 'darkmantle', 'grick', 'chuul', 'cloaker', 'roper', 'otyugh', 'gibbering-mouther', 'aboleth', 'drider', 'gray-ooze', 'ochre-jelly', 'black-pudding', 'gelatinous-cube', 'violet-fungus', 'shrieker-fungus', 'hook-horror', 'giant-spider', 'phase-spider', 'xorn', 'purple-worm', 'rust-monster', 'swarm-of-bats', 'giant-bat', 'troll', 'mind-flayer'],
    dungeon: ['skeleton', 'zombie', 'ghoul', 'ghast', 'wight', 'specter', 'shadow', 'mummy', 'gelatinous-cube', 'gray-ooze', 'ochre-jelly', 'black-pudding', 'mimic', 'animated-armor', 'animated-flying-sword', 'animated-rug-of-smothering', 'rust-monster', 'giant-rat', 'swarm-of-rats', 'giant-spider', 'cultist', 'cultist-fanatic', 'priest', 'mage', 'kobold-warrior', 'goblin-warrior', 'goblin-boss', 'hobgoblin-warrior', 'bugbear-warrior', 'minotaur-of-baphomet', 'minotaur-skeleton', 'gargoyle', 'flesh-golem', 'imp', 'quasit', 'otyugh', 'darkmantle', 'carrion-crawler', 'wraith', 'vampire-spawn', 'doppelganger', 'medusa', 'basilisk', 'giant-centipede', 'stirge', 'tough', 'tough-boss', 'bandit-captain'],
    urban: ['bandit', 'bandit-captain', 'tough', 'tough-boss', 'spy', 'assassin', 'guard', 'guard-captain', 'cultist', 'cultist-fanatic', 'noble', 'knight', 'priest', 'mage', 'warrior-veteran', 'gladiator', 'wererat', 'swarm-of-rats', 'giant-rat', 'doppelganger', 'vampire-spawn', 'imp', 'mastiff', 'pirate', 'berserker', 'commoner', 'scout', 'incubus', 'succubus', 'ghost'],
  };
  ENV_MONSTERS.wilderness = [...new Set([...ENV_MONSTERS.forest, ...ENV_MONSTERS.grassland, ...ENV_MONSTERS.hills])];
  ENV_MONSTERS.cavern = ENV_MONSTERS.underdark; ENV_MONSTERS.subterranean = ENV_MONSTERS.underdark;
  ENV_MONSTERS.city = ENV_MONSTERS.urban; ENV_MONSTERS.town = ENV_MONSTERS.urban; ENV_MONSTERS.village = ENV_MONSTERS.urban;

  // Text links: phrases in table results that point to another table.
  const LINKS = [
    [/\b(?:go to|roll on|consult)\s+(?:the\s+)?door table/i, 'tsat1.dgn.door'],
    [/\b(?:go to|roll on|consult)\s+(?:the\s+)?stairs table/i, 'tsat1.dgn.stairs'],
    [/\b(?:go to|roll on|consult)\s+(?:the\s+)?room(?: \/ room contents)? table/i, 'tsat1.dgn.room'],
    [/\b(?:go to|roll on|consult)\s+(?:the\s+)?passage table/i, 'tsat1.dgn.passage'],
    [/\b(?:go to|roll on)\s+(?:the\s+)?secret door(?: table)?/i, 'tsat1.dgn.secret_door'],
    [/\b(?:go (?:straight )?to|roll on)\s+(?:the\s+)?trap table/i, 'tsat1.dgn.trap'],
    [/\brandom architecture table/i, 'tsat1.dgn.architecture'],
    [/\broll on (?:the )?chasm table/i, null],
    [/\broll on (?:the )?cavern table/i, 'tsat2.cave.cavern'],
    [/\broll (?:again )?on (?:the )?tunnel table/i, 'tsat2.cave.tunnel'],
    [/\b(?:roll|rolls) on (?:the )?items? table/i, 'tsat2.items'],
    [/\broll on (?:the )?keywords? table/i, '@keyword'],
    [/\broll on (?:the )?(?:urban encounter|random urban encounter) table/i, '@enc:urban'],
    [/\bstructure table/i, null],
  ];

  // ------------------------------------------------------------------
  // createSolo
  // ------------------------------------------------------------------
  function createSolo(opts = {}) {
    // opts.bind: use opts.state in place (the engine's saved slot) instead of a copy.
    const st = opts.bind && opts.state ? opts.state : opts.state ? JSON.parse(JSON.stringify(opts.state)) : freshState(opts);
    migrate(st, opts);
    const rng = opts.rng || makeRng(st.seed);
    if (!opts.rng && st.rngState !== undefined) rng.setState(st.rngState);
    const listeners = [];
    let host = opts.host || {};       // { party(): [{id,name,level,mods:{str..},skills:{}}], ... } optional

    const d = n => rng.die(n);
    const save = () => { if (!opts.rng && rng.getState) st.rngState = rng.getState(); };
    const T = id => allTables()[id];
    const settings = st.settings;
    const partyLevels = () => { try { const p = host.party ? host.party() : []; return p.length ? p.map(m => m.level || 1) : [st.world.partyLevel || 1]; } catch (e) { return [1]; } };
    const avgLevel = () => { const l = partyLevels(); return Math.max(1, Math.round(l.reduce((a, b) => a + b, 0) / l.length)); };

    // ---- journal ----
    // Saved data must be plain JSON: drop functions, back-references and nested entries/threads.
    function plain(v, stack = []) {
      if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
      if (stack.includes(v)) return undefined;
      stack.push(v);
      let out;
      if (Array.isArray(v)) out = v.map(x => plain(x, stack)).filter(x => x !== undefined);
      else { out = {}; for (const k of Object.keys(v)) { if (k === 'entry' || k === 'thread' || k === 'entries') continue; const x = plain(v[k], stack); if (x !== undefined) out[k] = x; } }
      stack.pop();
      return out;
    }
    const now = () => (opts.clock ? opts.clock() : Date.now());
    function add(kind, title, text, data = {}, extra = {}) {
      const e = { id: 'j' + (++st.seq), kind, title, text: text || '', data: plain(data) || {}, at: now(), day: st.world.day, time: st.world.time, place: st.world.place || '', ...extra };
      st.journal.push(e);
      const jcap = opts.journalCap || 2000;
      // a full journal is folded into a "Story so far" summary rather than losing its oldest entries
      if (st.journal.length > jcap && !compacting) compact({ keep: Math.floor(jcap / 2), quiet: true });
      save();
      if (opts.sink) { try { opts.sink(e); } catch (err) { /* ignore */ } }
      listeners.forEach(fn => { try { fn(e, api); } catch (err) { /* a bad listener must not break play */ } });
      return e;
    }

    // ---- table rolling ----
    function dieOf(t) {
      if (t.list) return { count: 1, sides: t.list.length, offset: (t.offset || 1) };
      const m = String(t.die || 'd100').match(/^(\d*)d(\d+)$/);
      return m ? { count: +m[1] || 1, sides: +m[2], offset: 0 } : { count: 1, sides: 100, offset: 0 };
    }
    function pickRow(t, v) {
      const rows = t.rows || [];
      let r = rows.find(r => r[0] <= v && v <= r[1]);
      if (!r) { const lower = rows.filter(r => r[0] <= v); r = lower.length ? lower[lower.length - 1] : rows[0]; }
      return r;
    }
    // Expands "[d4] (1) x (2) y", "(roll d4) 1-2: X, 3-4: Y", "{d10*10+20}", "1d4 miles", "Loot 30%, Clue 30%".
    function expandText(text, notes) {
      let s = String(text || '');
      // {expr*mult+add}
      s = s.replace(/\{(\d*d\d+)(?:\*(\d+))?(?:\+(\d+))?\}/g, (m, ex, mul, plus) => { const r = rollExpr(rng, ex).total * (+mul || 1) + (+plus || 0); return String(r); });
      // [dN] (1) a (2) b ...  or [dN] (1-2) a (3-4) b
      s = s.replace(/(?:\[(?:roll\s+)?d(\d+)\]|\broll (?:a )?d(\d+)[.:]?)\s*((?:\(\d+(?:-\d+)?\)[^(]+){2,})/gi, (m, n1, n2, body) => {
        const n = n1 || n2; const v = d(+n); const opts = [...body.matchAll(/\((\d+)(?:-(\d+))?\)\s*([^(]+)/g)];
        const hit = opts.find(o => +o[1] <= v && v <= +(o[2] || o[1]));
        if (!hit) return m;
        notes.push(`d${n} = ${v}`);
        return `⟨${hit[3].trim().replace(/[.,;]$/, '')}⟩ `;
      });
      // (roll d4) 1-2: Passage, 3-4: Room  /  roll d4 to determine: 1-2 locked, 3-4 unlocked
      s = s.replace(/\(?(?:roll\s+)?(?:a\s+)?(?:1)?d(\d+)\)?(?: roll| to determine[^:.]*:?)?[:.,]?\s*((?:\d+(?:-\d+)?\s*[:=]?\s*[A-Za-z][^,.;()\d]*[,.;]?\s*){2,})/gi, (m, n, body) => {
        const opts = [...body.matchAll(/(\d+)(?:-(\d+))?\s*[:=]?\s*([A-Za-z][^,.;()\d]*)/g)];
        if (opts.length < 2 || +opts[0][1] !== 1) return m;
        const v = d(+n); const hit = opts.find(o => +o[1] <= v && v <= +(o[2] || o[1]));
        if (!hit) return m;
        notes.push(`d${n} = ${v}`);
        return `${m.trim().replace(/[,.;]$/, '')} → ⟨${hit[3].trim()}⟩. `;
      });
      // "d4 x 10 ft", "(d6+1) x 10 ft": roll the size
      s = s.replace(/\(?(\d*d\d+(?:\s*[+-]\s*\d+)?)\)?\s*(?:x|×)\s*(\d+)\s*(ft|feet|metres|meters|m)\b\.?/gi, (m, ex, mul, unit) => `${m.replace(/\.$/, '')} [${rollExpr(rng, ex.replace(/\s/g, '')).total * +mul} ${unit}]`);
      s = s.replace(/\((\d*d\d+)\s*x\s*(\d+)\)\s*(ft|feet)/gi, (m, ex, mul, unit) => `${m} [${rollExpr(rng, ex).total * +mul} ${unit}]`);
      // "1d6 exits", "1d4 miles", "2d4 levels": roll the number
      s = s.replace(/\b(\d*d\d+(?:\s*[+-]\s*\d+)?)\s+(exits?|rooms|miles|days|hours|gp|levels|times|creatures|blacksmiths|rangers|guards|bandits|people)\b/gi, (m, ex, unit) => `${m} [${Math.max(1, rollExpr(rng, ex.replace(/\s/g, '')).total)}]`);
      // "Clue, Loot, Random, SD all 30%"
      s = s.replace(/((?:[A-Z][A-Za-z]*,?\s*)+)all (\d+)%/g, (m, names, pct) => names.split(',').map(x => x.trim()).filter(Boolean).map(x => `${x} ${pct}%`).join(', '));
      // "Loot 30%" style chance rolls (only when it is short: a label and a percentage)
      s = s.replace(/\b(Loot|Clue|SD|Random|Trap|NPC|Boon|Bane|Enemy alive|Secret door|Mission relevant loot chance|Clue on (?:the |a )?body|Clue on body)\s*(\d{1,3})%/gi, (m, label, pct) => {
        const v = d(100); const ok = v <= +pct;
        notes.push(`${label} ${pct}%: d100 = ${v}${ok ? ' ✓' : ''}`);
        return `${label} ${pct}% ${ok ? '✔' : '✘'}`;
      });
      // "(50% mostly empty)" / "25% chance" / "40% Secret door"
      s = s.replace(/(\d{1,3})% (chance(?: of| that)?|[a-z][a-z ]{2,24})/gi, (m, pct, what) => {
        if (/✔|✘/.test(m)) return m;
        const v = d(100); const ok = v <= +pct;
        notes.push(`${pct}% ${what.trim()}: d100 = ${v}${ok ? ' ✓' : ''}`);
        return `${pct}% ${what} ${ok ? '✔' : '✘'}`;
      });
      return s;
    }
    // Finds things the app can roll for you: checks, saves, damage, encounters, other tables.
    function findActions(text) {
      const acts = []; const s = String(text || ''); const tier = tierOf(avgLevel());
      for (const m of s.matchAll(/DC\s*(\d+)\s*(\+\s*tier)?\s*(?:\(?\s*)?(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)?\s*\(?\s*(Athletics|Acrobatics|Sleight of Hand|Stealth|Arcana|History|Investigation|Nature|Religion|Animal Handling|Insight|Medicine|Perception|Survival|Deception|Intimidation|Performance|Persuasion)?\)?\s*(saving throw|save|check)?/gi)) {
        const dc = +m[1] + (m[2] ? tier : 0); const skill = m[4] ? m[4].toLowerCase() : null; const ab = m[3] ? ABIL[m[3].toLowerCase()] : (skill ? SKILL_ABILITY[skill] : null);
        if (!ab && !skill) continue;
        const isSave = /sav/i.test(m[5] || '') && !skill;
        acts.push({ type: isSave ? 'save' : 'check', ability: ab, skill, dc, label: `${isSave ? (m[3] || '') + ' save' : (skill ? cap(skill) : (m[3] || '') + ' check')} DC ${dc}` });
      }
      for (const m of s.matchAll(/(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)?\s*damage/gi))
        acts.push({ type: 'damage', dice: m[1].replace(/\s/g, ''), damageType: m[2] ? m[2].toLowerCase() : '', label: `Take ${m[1].replace(/\s/g, '')} ${m[2] || ''} damage` });
      const enc = s.match(/\b(easy|medium|hard|deadly)\s+(?:combat\s+)?encounter/i) || (/level[- ]appropriate encounter|monster ambush|monster!/i.test(s) ? [null, 'random'] : null);
      if (enc) acts.push({ type: 'encounter', difficulty: enc[1].toLowerCase(), label: `Build a ${enc[1].toLowerCase() === 'random' ? '' : enc[1].toLowerCase() + ' '}encounter` });
      if (/\bquest\b/i.test(s) && /chapter 7|generate a quest|with quest|information about possible quest/i.test(s)) acts.push({ type: 'quest', label: 'Generate the quest' });
      if (/\bNPC\b|traveller|stranger|hermit|merchant/i.test(s) && !/\bNPC\s*\d+%/.test(s)) acts.push({ type: 'npc', label: 'Generate this NPC' });
      if (/\bclue\b/i.test(s)) acts.push({ type: 'clue', label: 'Roll a clue' });
      if (/\bboon\b/i.test(s) && /roll|table|gain/i.test(s)) acts.push({ type: 'roll', table: 'tsat2.boons', label: 'Roll a boon' });
      if (/\bbane\b/i.test(s) && /roll|table/i.test(s)) acts.push({ type: 'roll', table: 'tsat2.banes', label: 'Roll a bane' });
      if (/random dungeon generation|small dungeon|crypt found/i.test(s)) acts.push({ type: 'dungeon', label: 'Start a dungeon here' });
      for (const m of s.matchAll(/\b(?:Go to|roll again(?: on)?) (?:either )?(?:the )?(Tunnel|Cavern)(?: or (Tunnel|Cavern))? table/gi)) [m[1], m[2]].filter(Boolean).forEach(k => acts.push({ type: 'roll', table: `tsat2.cave.${k.toLowerCase()}`, label: `➡️ ${cap(k.toLowerCase())}` }));
      if (/\d+% (?:combat )?encounter ✔/i.test(s)) acts.push({ type: 'encounter', difficulty: 'random', label: 'Build the encounter' });
      if (/unmarked settlement/i.test(s)) acts.push({ type: 'roll', table: 'tsat1.unmarked_type', label: 'What settlement?' });
      return dedupe(acts);
    }
    const dedupe = a => a.filter((x, i) => a.findIndex(y => y.label === x.label) === i);

    function roll(id, o = {}) {
      const depth = o.depth || 0;
      if (typeof id === 'string' && id.startsWith('@')) return special(id, o);
      const t = T(id);
      if (!t) return { id, name: id, text: `(no table "${id}" loaded)`, missing: true, children: [], actions: [] };
      const res = { id, name: t.name, source: t.source, children: [], notes: [], actions: [] };
      if (t.list) {
        const i = d(t.list.length) - 1; res.value = i + (t.offset || 1); res.die = `d${t.list.length}`; res.text = t.list[i];
      } else if (t.groups && !t.rows) {
        const g = t.groups[d(t.groups.length) - 1]; res.text = `${g[0]}: ${g[1][d(g[1].length) - 1]}`;
        if (id === 'tsat2.enc_gen') res.children.push(roll('@keyword', { n: 2, depth: depth + 1 }));
      } else if (t.parts) {
        res.text = t.parts.map(p => p[d(p.length) - 1]).join(' ');
      } else if (t.columns && !Array.isArray(t.columns)) {
        res.text = Object.entries(t.columns).map(([k, col]) => `${k}: ${col[d(col.length) - 1]}`).join(' · ');
      } else if (Array.isArray(t.columns)) {
        res.text = t.columns[0].slice(2).map((_, i) => { const r = t.columns.find(r => { const v = d(100); return r[0] <= v && v <= r[1]; }) || t.columns[d(t.columns.length) - 1]; return r[2 + i]; }).join(' ');
        // roll once per column (the find above re-rolls per row, so do it properly)
        res.text = t.columns[0].slice(2).map((_, i) => { const v = d(100); const r = t.columns.find(r => r[0] <= v && v <= r[1]) || t.columns[0]; return r[2 + i]; }).join(' ');
      } else if (t.rows) {
        const dd = dieOf(t); let v = 0; for (let i = 0; i < dd.count; i++) v += d(dd.sides);
        const mod = (o.mod || 0) + (o.boss && t.bossBonus ? t.bossBonus : 0);
        res.raw = v; res.value = v + mod; res.die = t.die; res.mod = mod;
        const r = pickRow(t, res.value);
        res.row = r; res.text = r[2]; res.meta = r[3] || {};
        if (r.length > 3 && typeof r[3] !== 'object') res.cells = r.slice(3);   // e.g. trap rows
        if (id === 'tsat1.dgn.trap') { res.text = `${r[2]} · notice DC ${r[3]}, save DC ${r[4]}, damage ${r[5]}`; }
        const link = res.meta.roll;
        if (link && depth < 3) res.children.push(roll(link, { depth: depth + 1 }));
        if (res.meta.encounter) res.actions.push({ type: 'encounter', difficulty: res.meta.encounter, label: `Build a ${res.meta.encounter} encounter` });
      }
      res.text = expandText(res.text, res.notes);
      // follow "go to X table" links
      if (depth < 3) LINKS.forEach(([re, to]) => { if (to && re.test(res.text) && !res.children.some(c => c.id === to)) res.children.push(roll(to, { depth: depth + 1 })); });
      res.actions = dedupe(res.actions.concat(findActions(res.text)));
      save();
      return res;
    }
    // Pseudo tables starting with @
    function special(id, o) {
      if (id === '@keyword') { const k = keywords(o.n || 2, { log: false }); return { id, name: 'Keywords', text: k.words.join(' · '), children: [], actions: [] }; }
      if (id === '@npc') { const n = npc({ log: false }); return { id, name: 'NPC', text: n.summary, npc: n, children: [], actions: [] }; }
      if (id === '@events') return roll(pickEnv(st.world.env) === 'urban' ? 'tsat1.events.urban' : 'tsat1.events.wilderness', o);
      if (id === '@feature') return roll(pickEnv(st.world.env) === 'dungeon' ? 'tsat2.dungeon_feature' : 'tsat2.wild_feature', o);
      if (id === '@event') return randomEvent({ log: false }).result;
      if (id.startsWith('@enc:')) return encounterRoll(id.slice(5), { log: false }).result;
      return { id, name: id, text: '', children: [], actions: [] };
    }
    const flatText = (r, depth = 0) => [r.text, ...(r.children || []).map(c => `${c.name}: ${flatText(c, depth + 1)}`)].filter(Boolean).join(' ↳ ');
    function logRoll(kind, title, res, data = {}) { return add(kind, title, flatText(res), { result: res, ...data }); }

    // ---- ORACLE ----
    function oracle(id) { const all = allOracles(); return all[id || settings.oracle] || all.tsat2 || all.generic; }
    function ask(question, likelihood = 'possible', o = {}) {
      const orc = oracle(o.oracle);
      const mod = typeof likelihood === 'number' ? likelihood : (orc.mods[likelihood] ?? 0);
      const raw = d(20); const total = raw + mod + (o.extraMod || 0);
      let answer = (orc.results.find(r => r[0] <= total && total <= r[1]) || orc.results[orc.results.length - 1])[2];
      let interrupt = null;
      if (orc.nat1 && raw === 1) interrupt = { kind: 'combat', text: orc.nat1 };
      if (orc.nat20 && raw === 20) interrupt = { kind: 'event', text: orc.nat20 };
      const out = { question, likelihood, mod, raw, total, answer, oracle: orc.name, interrupt, children: [] };
      if (/and|but/i.test(answer) && settings.keywordOnTwist) out.children.push(roll('@keyword', { n: 2 }));
      if (/Maybe/.test(answer)) out.hint = 'Maybe: make a relevant ability check, or ask a follow-up question.';
      if (interrupt && interrupt.kind === 'event') out.children.push(randomEvent({ log: false }).result);
      if (interrupt && interrupt.kind === 'combat') out.actions = [{ type: 'encounter', difficulty: 'random', label: 'Build the encounter' }];
      const likeName = (LIKELIHOOD.find(l => l[0] === likelihood) || [0, `${mod >= 0 ? '+' : ''}${mod}`])[1];
      if (o.log !== false) out.entry = add('oracle', question || 'Oracle', `${answer}${interrupt ? ' ⚡ ' + interrupt.text : ''}`, { ...out, likeName, dice: `d20 ${raw} ${mod >= 0 ? '+' : '−'} ${Math.abs(mod)} = ${total}` });
      return out;
    }
    function keywords(n = 2, o = {}) {
      const ids = (o.list ? [o.list] : settings.keywordLists).filter(id => T(id));
      if (!ids.length) ids.push('generic.keywords');
      const words = []; for (let i = 0; i < n; i++) { const t = T(ids[d(ids.length) - 1]); words.push(t.list[d(t.list.length) - 1]); }
      const out = { words };
      if (o.log !== false) out.entry = add('keyword', o.question || 'Keywords', words.join(' · '), { words });
      return out;
    }
    // TSAT2: use a check result as the oracle likelihood
    function likelihoodFromCheck(total) {
      const t = T('tsat2.check_to_likelihood');
      if (!t) return total >= 20 ? 'certain' : total >= 17 ? 'highly_likely' : total >= 14 ? 'likely' : total >= 11 ? 'possible' : total >= 7 ? 'unlikely' : total >= 3 ? 'highly_unlikely' : 'impossible';
      return (pickRow(t, Math.max(1, total))[3] || {}).mod || 'possible';
    }

    // ---- RANDOM EVENTS / ENCOUNTERS ----
    function pickEnv(env) { env = (env || st.world.env || 'wilderness').toLowerCase(); return /dungeon|crypt|tomb|cave|cavern|underdark|ruin|mine/.test(env) ? 'dungeon' : /urban|city|town|village|settlement|hamlet|tavern/.test(env) ? 'urban' : 'wilderness'; }
    function encounterRoll(env, o = {}) {
      const e = pickEnv(env);
      const ids = [`tsat1.enc.${e}`, `tsat2.enc.${e}`].filter(id => T(id));
      const id = ids.length ? ids[d(ids.length) - 1] : `generic.enc.${e}`;
      const result = roll(id);
      const out = { env: e, result };
      if (o.log !== false) out.entry = logRoll('event', `${cap(e)} encounter`, result);
      return out;
    }
    function randomEvent(o = {}) {
      const e = pickEnv(o.env);
      const v = d(100); let result;
      if (T('tsat1.element') && v <= 25) {   // story elements: several seeds to combine
        const seeds = []; for (let i = 0; i < 3; i++) seeds.push(roll('tsat1.element'));
        result = { id: 'story', name: 'Story elements', text: seeds.map(s => `${s.text}: ${s.children.map(c => c.text).join(', ')}`).join(' + '), children: [], actions: [] };
      } else if (T('tsat2.enc_gen') && v <= 45) result = roll('tsat2.enc_gen');
      else if (e !== 'dungeon' && v <= 60 && T(`tsat1.events.${e}`)) result = roll(`tsat1.events.${e}`);
      else result = encounterRoll(e, { log: false }).result;
      const out = { result };
      if (o.log !== false) out.entry = logRoll('event', o.title || 'Random event', result);
      return out;
    }
    // "Do I notice anything else?" (TSAT2)
    function notice(o = {}) { const r = roll(T('tsat2.notice') ? 'tsat2.notice' : 'generic.notice'); return o.log === false ? r : (logRoll('event', 'Noticed', r), r); }

    // ---- ENCOUNTER BUILDER (engine XP budget, SRD monsters) ----
    function buildEncounter(difficulty = 'random', o = {}) {
      const rules = E.rules; const M = E.MONSTERS || {};
      if (difficulty === 'random') difficulty = roll(T('tsat2.difficulty') ? 'tsat2.difficulty' : 'generic.difficulty').text.toLowerCase();
      difficulty = String(difficulty).toLowerCase();
      const levels = o.levels || partyLevels();
      const env = (o.env || st.world.terrain || st.world.env || 'dungeon').toLowerCase();
      const pool0 = (ENV_MONSTERS[env] || ENV_MONSTERS[pickEnv(env)] || ENV_MONSTERS.dungeon).filter(s => M[s]);
      if (!rules || !Object.keys(M).length) return { difficulty, env, monsters: [], text: `${cap(difficulty)} encounter (load the engine for monsters)` };
      const budget = rules.encounterDifficulty(levels, []).budget;
      const target = { easy: budget.low * 0.7, medium: budget.low, hard: budget.moderate, deadly: budget.high }[difficulty] || budget.low;
      const xpOf = s => rules.XP_BY_CR[String(M[s].cr)] || 0;
      const pool = pool0.filter(s => E.rules.crValue(M[s].cr) > 0 && xpOf(s) <= target * 1.05);
      if (!pool.length) return { difficulty, env, monsters: [], text: 'No fitting monster in this environment.' };
      // leader: the strongest that fits, chosen at random from the top half
      const sorted = pool.slice().sort((a, b) => xpOf(b) - xpOf(a));
      const lead = sorted[d(Math.max(1, Math.ceil(sorted.length / 2))) - 1];
      const picks = [lead]; let xp = xpOf(lead);
      // at most two kinds: the leader, plus one weaker companion of the same creature type (or more of the leader)
      const kin = pool.filter(s => s !== lead && (M[s].type || '').split(' ')[0] === (M[lead].type || '').split(' ')[0] && xpOf(s) <= xpOf(lead) && xpOf(s) * 8 >= xpOf(lead));
      const mate = kin.length && d(3) > 1 ? kin[d(kin.length) - 1] : lead;
      let guard = 0;
      while (xp < target * 0.8 && guard++ < 12 && picks.length < 8) {
        const cands = [mate, lead, ...kin.slice().sort((a, b) => xpOf(b) - xpOf(a))].filter(s => xp + xpOf(s) <= target * 1.1);
        if (!cands.length) break;
        const s = cands[0]; picks.push(s); xp += xpOf(s);
      }
      const diff = rules.encounterDifficulty(levels, picks.map(s => M[s].cr));
      const counts = {}; picks.forEach(s => counts[s] = (counts[s] || 0) + 1);
      const monsters = Object.entries(counts).map(([slug, count]) => ({ slug, count, name: M[slug].name, cr: M[slug].cr }));
      const text = monsters.map(m => `${m.count > 1 ? m.count + '× ' : ''}${m.name} (CR ${m.cr})`).join(', ');
      return { difficulty, env, monsters, xp: diff.xp, rating: diff.rating, text: `${cap(difficulty)} (${diff.rating}, ${diff.xp} XP): ${text}` };
    }

    // ---- NPCs ----
    function npc(o = {}) {
      const has = T('tsat1.npc.race');
      const parts = {};
      if (has) {
        const race = roll('tsat1.npc.race'); parts.race = race.children[0] ? race.children[0].text : race.text;
        parts.gender = roll('tsat1.npc.gender').text; parts.alignment = roll('tsat1.npc.alignment').text;
        const walk = roll('tsat1.npc.walk'); parts.walk = walk.children[0] ? (walk.text.startsWith('Adventurer') ? `Adventurer (${walk.children[0].text}, level ${d(20) <= 14 ? d(5) : 4 + d(11)})` : walk.children[0].text) : walk.text;
        parts.disposition = roll('tsat1.npc.disposition').text; parts.wealth = roll('tsat1.npc.wealth').text;
        parts.age = d(100) * (/dwarf/i.test(parts.race) ? 4 : /elf/i.test(parts.race) && !/half/i.test(parts.race) ? 6 : 1);
      } else {
        const g = GENERIC.npc; parts.race = g.race[d(g.race.length) - 1]; parts.gender = d(2) === 1 ? 'Male' : 'Female'; parts.walk = g.job[d(g.job.length) - 1];
        parts.disposition = g.mood[d(g.mood.length) - 1]; parts.wealth = g.wealth[d(g.wealth.length) - 1]; parts.age = 15 + d(60);
      }
      const em = roll(T('tsat1.npc.emotion') ? 'tsat1.npc.emotion' : 'generic.emotion');
      parts.emotion = em.meta.emotion || em.text; parts.emotionMod = em.meta.mod || 0;
      parts.name = o.name || randomName(parts.gender);
      if (T('tsat1.npc.walk') && d(100) <= 30) parts.motive = keywords(2, { log: false }).words.join(' / ');
      const summary = `${parts.name}: ${parts.age ? parts.age + '-year-old ' : ''}${(parts.gender || '').toLowerCase()} ${(parts.race || '').toLowerCase()} ${(parts.walk || '').toLowerCase()}. ${parts.disposition}, ${parts.wealth ? parts.wealth.toLowerCase() : ''}. Feels ${String(parts.emotion).toLowerCase()} towards you (${parts.emotionMod >= 0 ? '+' : ''}${parts.emotionMod}).${parts.motive ? ' Motive hint: ' + parts.motive + '.' : ''} ${parts.alignment ? '(' + parts.alignment + ')' : ''}`;
      const out = { ...parts, summary };
      if (o.log !== false) { out.entry = add('npc', parts.name, summary, { npc: parts }); if (o.track !== false) out.thread = thread('npc', parts.name, summary, { npc: parts }); }
      return out;
    }
    function randomName(gender) {
      const c = T('tsat2.city.citizens');
      if (c && d(2) === 1) { for (let i = 0; i < 6; i++) { const r = c.rows[d(c.rows.length) - 1][2].split(',')[0].trim(); if (r) return r; } }
      const g = GENERIC.names; return `${g.first[d(g.first.length) - 1]} ${g.last[d(g.last.length) - 1]}`;
    }
    // TSAT1 ch.12: does the NPC agree? d20 + emotion modifier + your Cha/skill modifier.
    // "Does Kella agree?", "Do the goblin cooks agree?"
    function agreeQuestion(name) {
      let n = String(name || 'the NPC').trim();
      if (/^the\s/i.test(n)) n = 'the ' + n.slice(4);
      const plural = /^the\s/.test(n) && /[^s]s$/i.test(n.split(/\s+/).pop());
      return `${plural ? 'Do' : 'Does'} ${n} agree?`;
    }
    function npcReaction(o = {}) {
      const orc = allOracles().npc || allOracles().generic;
      const emo = o.emotionMod ?? 0; const pc = o.pcMod ?? 0;
      const raw = d(20); const total = raw + emo + pc;
      const answer = (orc.results.find(r => r[0] <= total && total <= r[1]) || orc.results[orc.results.length - 1])[2];
      const out = { raw, total, answer };
      out.entry = add('oracle', o.question || agreeQuestion(o.name), answer, { ...out, dice: `d20 ${raw} + emotion ${emo} + you ${pc} = ${total}` });
      return out;
    }

    // ---- QUESTS / VILLAINS ----
    function quest(o = {}) {
      const p = roll(T('tsat1.quest') ? 'tsat1.quest' : 'generic.quest');
      const src = T('tsat1.quest_source') ? roll('tsat1.quest_source') : null;
      const name = T('tsat2.quest_name') ? roll('tsat2.quest_name').text : null;
      const kw = keywords(3, { log: false }).words;
      const title = name || p.text.split('→').pop().trim();
      const text = `${p.text}.${src ? ' You hear of it through: ' + flatText(src) + '.' : ''} Keywords: ${kw.join(', ')}. Ask the oracle WHO, WHAT, WHY, WHERE, WHEN and HOW.`;
      const out = { title, problem: p.text, source: src && src.text, keywords: kw };
      if (o.log !== false) { out.entry = add('quest', title, text, out); if (o.track !== false) out.thread = thread('quest', title, text, out); }
      return out;
    }
    function villain(o = {}) {
      const type = roll(T('tsat2.monster_type') ? 'tsat2.monster_type' : 'generic.monster_type').text.replace(/s$/, '');
      const bits = { type };
      ['tsat2.villain.motivation', 'tsat2.villain.disposition', 'tsat2.villain.methods', 'tsat2.villain.flaws', 'tsat2.villain.likeable'].forEach(id => { if (T(id)) bits[id.split('.').pop()] = roll(id).text; });
      const ft = T('tsat2.villain.features');
      if (ft) { const g = Object.entries(ft.byType).find(([k]) => k.split(',').some(x => type.toLowerCase().startsWith(x))) || Object.entries(ft.byType)[3]; bits.feature = g[1][d(g[1].length) - 1]; }
      if (type === 'Humanoid' && T('tsat2.humanoid')) bits.humanoid = roll('tsat2.humanoid').text;
      bits.keywords = keywords(2, { log: false }).words;
      const text = Object.entries(bits).map(([k, v]) => `${cap(k)}: ${Array.isArray(v) ? v.join(', ') : v}`).join('\n');
      const out = { ...bits, text };
      if (o.log !== false) { out.entry = add('villain', `Villain (${bits.humanoid || type})`, text, bits); out.thread = thread('villain', o.name || `The ${bits.humanoid || type} villain`, text, bits); }
      return out;
    }

    // ---- TRAVEL / CAMP / FATE ----
    function weather(o = {}) {
      const w = T('tsat1.weather'); const season = (o.season || st.world.season || 'summer').toLowerCase();
      if (!w) { const g = GENERIC.weather; return g[d(g.length) - 1]; }
      let v = d(20) + (/desert/.test(st.world.terrain) ? 5 : /mountain|arctic|ice/.test(st.world.terrain) ? -5 : 0);
      v = Math.max(1, Math.min(20, v));
      return (w.seasons[season] || w.seasons.summer).find(r => r[0] <= v && v <= r[1])[2];
    }
    // One travel day: weather, the morning fate roll, encounters on the road, maybe an unmarked settlement, camp.
    function travelDay(o = {}) {
      const w = st.world; Object.assign(w, pick(o, ['terrain', 'population', 'season', 'mode']));
      w.env = 'wilderness';
      const lines = []; const results = [];
      const wx = weather(); w.weather = wx; lines.push(`Weather: ${wx}.`);
      const modes = (T('tsat1.travel_modes') || {}).rows || [];
      const mode = modes.find(m => m[0].toLowerCase().startsWith(String(w.mode || 'foot').toLowerCase())) || ['Foot', 0, 24];
      const difficult = o.difficultTerrain || /mountain|swamp|forest|jungle|arctic/.test(w.terrain || '');
      const miles = difficult ? Math.floor(mode[2] / 2) : mode[2];
      lines.push(`${mode[0]}: ${miles} miles${difficult ? ' (difficult terrain)' : ''}.`);
      if (settings.fateRolls) { const f = fate({ log: false }); if (f.happened.length) { lines.push('Fate: ' + f.happened.map(x => `${x.who}: ${x.text}`).join(' | ')); results.push(...f.results); } }
      const er = (T('tsat1.enc_rolls') || GENERIC.encRolls).wilderness[w.population || 'medium'] || [4, 2];
      const thr = (T('tsat1.enc_rolls') || GENERIC.encRolls).threshold || 25;
      const n = o.night ? er[1] : er[0]; let hits = 0;
      for (let i = 0; i < n; i++) if (d(100) <= thr) hits++;
      lines.push(`Encounter checks: ${n} × d100 (≤ ${thr}): ${hits} encounter${hits === 1 ? '' : 's'}.`);
      for (let i = 0; i < hits; i++) { const r = d(2) === 1 ? encounterRoll('wilderness', { log: false }).result : randomEvent({ env: 'wilderness', log: false }).result; results.push(r); lines.push(`• ${flatText(r)}`); }
      const um = T('tsat1.unmarked');
      if (um && d(100) <= (um.chance[w.population || 'medium'] || 10) / 2) { const s = roll('tsat1.unmarked_type'); results.push(s); lines.push(`You come across an unmarked settlement: ${s.text}`); }
      w.day += 1; w.time = 'evening';
      const camp = campNight({ log: false }); lines.push(camp.text); results.push(...camp.results);
      w.time = 'morning';
      const entry = add('travel', `Day ${w.day - 1}: travelling (${w.terrain || 'wilderness'})`, lines.join('\n'), { results, miles });
      return { lines, results, entry, miles };
    }
    function campNight(o = {}) {
      const dcs = (T('tsat1.camp_dc') || GENERIC.camp).dc; const terrain = (st.world.terrain || 'forest').toLowerCase();
      const dc = dcs[Object.keys(dcs).find(k => terrain.includes(k)) || 'grassland'] || 8;
      const results = []; const lines = [];
      let best = null;
      try { best = host.check ? host.check('survival', dc, { label: 'Find a campsite' }) : null; } catch (e) { best = null; }
      const success = best ? best.total >= dc : d(20) + 2 >= dc;
      lines.push(`Campsite: Survival DC ${dc}${best ? ` (${best.name || 'party'} rolled ${best.total})` : ''}: ${success ? 'found a good spot' : 'no good spot'}.`);
      const like = success ? (best && best.total >= dc + 5 ? 'highly_unlikely' : 'unlikely') : 'likely';
      const q = ask('Is the party disturbed while resting?', like, { oracle: 'tsat1', log: false });
      if (/Yes|Maybe/.test(q.answer) && (q.answer.startsWith('Yes') || d(2) === 1)) {
        const w = roll(T('tsat1.disturbance') ? 'tsat1.disturbance' : 'generic.disturbance'); results.push(w);
        lines.push(`Disturbed in the night: ${flatText(w)}`);
      } else lines.push('The night passes quietly. Long rest.');
      const text = lines.join(' ');
      if (o.log !== false) add('camp', 'Night camp', text, { results });
      return { text, results, success };
    }
    function fate(o = {}) {
      const names = (() => { try { const p = host.party ? host.party() : []; return p.length ? p.map(m => m.name) : ['You']; } catch (e) { return ['You']; } })();
      const results = []; const happened = [];
      names.forEach(n => { const r = roll(T('tsat2.fate') ? 'tsat2.fate' : 'generic.fate'); if (!/Nothing/.test(r.text)) { const when = T('tsat2.fate.when') ? roll('tsat2.fate.when').text : ''; results.push(r); happened.push({ who: n, text: flatText(r) + (when ? ` (news of something from: ${when})` : '') }); } });
      if (o.log !== false) add('fate', 'Morning fate rolls', happened.length ? happened.map(h => `${h.who}: ${h.text}`).join('\n') : 'Nothing out of the ordinary today.', { results });
      return { happened, results };
    }

    // ---- 6d12 exploration (TSAT2) ----
    function explore(area = 'room', o = {}) {
      const t = T('tsat2.6d12') || GENERIC.sixd12;
      const col = { wild: 0, wildspecial: 1, room: 2, roomspecial: 3, passage: 4 }[String(area).toLowerCase().replace(/[^a-z]/g, '')] ?? 2;
      const dice = { monsters: d(12), clues: d(12), feature: d(12), npc: d(12), treasure: d(12), event: d(12) };
      const found = []; const results = [];
      const env = col <= 1 ? 'wilderness' : 'dungeon';
      if (dice.monsters >= t.monsters[col]) { const enc = buildEncounter('random', { env: o.env || (col <= 1 ? st.world.terrain || 'forest' : 'dungeon') }); found.push(`⚔️ Monsters: ${enc.text}`); results.push({ type: 'encounter', encounter: enc }); }
      if (dice.clues >= t.clues[col]) { const c = roll(env === 'dungeon' && T('tsat1.dgn.clue') ? 'tsat1.dgn.clue' : T('tsat1.wild.clue') ? 'tsat1.wild.clue' : 'generic.clue'); found.push(`🔎 Clue: ${c.text}`); results.push(c); }
      const f = (t.feature[col] || []).find(r => r[0] <= dice.feature && dice.feature <= r[1]);
      if (f) {
        const n = f[2] === 'two features' ? 2 : 1;
        if (f[2] === 'trap') { const tr = roll(T('tsat1.dgn.trap') ? 'tsat1.dgn.trap' : 'generic.trap'); found.push(`⚠️ Trap: ${tr.text}`); results.push(tr); }
        else for (let i = 0; i < n; i++) { const fe = roll(env === 'dungeon' ? (T('tsat2.dungeon_feature') ? 'tsat2.dungeon_feature' : 'generic.feature') : (T('tsat2.wild_feature') ? 'tsat2.wild_feature' : 'generic.feature')); found.push(`🏛️ Feature: ${flatText(fe)}`); results.push(fe); }
      }
      if (dice.npc >= t.npc[col]) { const n = npc({ log: false }); found.push(`🧑 NPC: ${n.summary}`); results.push({ type: 'npc', npc: n }); }
      const enemies = !!results.find(r => r.type === 'encounter') || o.enemies;
      const tr = (t.treasure[col] || {})[enemies ? 'enemies' : 'none'] || [];
      const tt = tr.find(r => r[0] <= dice.treasure && dice.treasure <= r[1]);
      if (tt) { const it = tt[2] === 'mundane item' && T('tsat2.items') ? ': ' + roll('tsat2.items').text : ''; found.push(`💰 Treasure: ${tt[2]}${it}`); }
      const ev = (t.event[col] || []).find(r => r[0] <= dice.event && dice.event <= r[1]);
      if (ev) {
        const map = { bane: 'tsat2.banes', boon: 'tsat2.boons', 'skill challenge': 'tsat2.skill' };
        const r = ev[2] === 'random event' ? randomEvent({ env, log: false }).result : roll(T(map[ev[2]]) ? map[ev[2]] : 'generic.event');
        found.push(`✨ ${cap(ev[2])}: ${flatText(r)}`); results.push(r);
      }
      const label = ['Wilderness', 'Special wilderness', 'Room', 'Special room', 'Passage'][col];
      const text = found.length ? found.join('\n') : 'Nothing of note here.';
      const out = { dice, found, results, text };
      if (o.log !== false) out.entry = add('explore', `Explore: ${label}`, text, { dice, results });
      return out;
    }

    // ---- Dungeon / cavern / city crawls (TSAT1 ch.8, TSAT2 ch.2) ----
    function dungeonStart(o = {}) {
      const size = roll(T('tsat1.dgn.size') ? 'tsat1.dgn.size' : 'generic.size');
      const done = size.text.match(/\d+d\d+(?:\s*\+\s*\d+)?[^[\d]*\[(\d+)\]/); const m = size.text.match(/(\d+d\d+(?:\+\d+)?)/); const rooms = done ? +done[1] : m ? rollExpr(rng, m[1]).total : 99;
      const type = roll(T('tsat1.dgn.type') ? 'tsat1.dgn.type' : 'generic.dungeon_type').text;
      const act = ['deathly quiet', 'quiet', 'fairly quiet', 'active', 'busy', 'insane'][Math.min(5, d(6) - 1)];
      st.dungeon = { name: o.name || type, type, roomsTotal: rooms, roomsSeen: 0, activity: act, level: 1 };
      st.world.env = 'dungeon';
      const start = T('tsat1.dgn.start') ? roll('tsat1.dgn.start') : null;
      const text = `${type}. ${size.text} → ${rooms} rooms. Activity: ${act}.${start ? ' Entrance: ' + flatText(start) : ''}`;
      add('dungeon', `New dungeon: ${type}`, text, { dungeon: st.dungeon, start });
      thread('place', o.name || type, text, { dungeon: true });
      return { dungeon: st.dungeon, start, text };
    }
    function dungeonStep(kind = 'passage', o = {}) {
      const dg = st.dungeon || dungeonStart().dungeon;
      const parts = []; const results = [];
      const lim = dg.roomsSeen >= dg.roomsTotal;
      if (kind === 'room') {
        dg.roomsSeen++;
        const r = roll('tsat1.dgn.room'); const c = roll('tsat1.dgn.room_contents', { mod: o.mod || 0 });
        results.push(r, c); parts.push(`Room ${dg.roomsSeen}/${dg.roomsTotal}: ${flatText(r)}`, `Contents: ${flatText(c)}`);
        if (lim) parts.push('This is the last room: exits here are dead ends.');
      } else if (kind === 'passage') {
        const p = roll('tsat1.dgn.passage'); const c = roll('tsat1.dgn.passage_contents', { mod: o.mod || 0 });
        results.push(p, c); parts.push(`Passage: ${flatText(p)}`, `Contents: ${flatText(c)}`);
      } else { const r = roll(kind.includes('.') ? kind : `tsat1.dgn.${kind}`); results.push(r); parts.push(flatText(r)); }
      // wandering encounters by activity (per step, 1 roll scaled)
      const act = ((T('tsat1.enc_rolls') || GENERIC.encRolls).dungeon || {})[dg.activity] || 2;
      if (d(100) <= act * 4) { const e = encounterRoll('dungeon', { log: false }).result; results.push(e); parts.push(`Wandering: ${flatText(e)}`); }
      const text = parts.join('\n');
      const entry = add('dungeon', `${dg.name}: ${cap(kind)}`, text, { results });
      return { text, results, entry, actions: dedupe(results.flatMap(r => r.actions || [])) };
    }
    function caveStep(kind = 'tunnel') { const r = roll(`tsat2.cave.${kind}`); logRoll('dungeon', `Cavern: ${cap(kind)}`, r); return r; }
    function cityStep(o = {}) {
      st.world.env = 'urban';
      const parts = []; const results = [];
      ['tsat2.city.street', 'tsat2.city.street_desc', 'tsat2.city.street_activity'].forEach(id => { if (T(id)) { const r = roll(id); results.push(r); parts.push(`${T(id).name}: ${r.text}`); } });
      if (T('tsat2.city.street_details') && d(2) === 1) { const r = roll('tsat2.city.street_details'); results.push(r); parts.push(`Detail: ${r.text}`); }
      if (T('tsat2.city.street_event') && d(2) === 1) { const r = roll('tsat2.city.street_event'); results.push(r); parts.push(`Event: ${flatText(r)}`); }
      if (o.district) { const id = `tsat2.city.dist.${o.district}`; if (T(id) && d(100) <= 30) { const r = roll(id); results.push(r); parts.push(`Disturbance in the district: ${r.text}`); } }
      const er = ((T('tsat1.enc_rolls') || GENERIC.encRolls).urban || {})[st.world.settlement || 'town'] || [6, 3];
      if (d(100) <= 25 * er[0] / 6) { const r = encounterRoll('urban', { log: false }).result; results.push(r); parts.push(`Encounter: ${flatText(r)}`); }
      if (!parts.length) parts.push('The streets are quiet.');
      const entry = add('city', `Streets of ${st.world.place || 'the city'}`, parts.join('\n'), { results });
      return { text: parts.join('\n'), results, entry };
    }
    function tavern() {
      const name = T('tsat1.tavern_name') ? roll('tsat1.tavern_name').text : 'The Wayfarer\'s Rest';
      const det = T('tsat1.tavern') ? roll('tsat1.tavern').text : '';
      const n = parseInt((det.match(/Rumours: (\d+)/) || [])[1] || '0', 10);
      const rumours = []; for (let i = 0; i < n; i++) rumours.push(rumour({ log: false }).text);
      const text = `${det}${rumours.length ? '\nRumours:\n• ' + rumours.join('\n• ') : ''}`;
      add('city', name, text, { rumours }); thread('place', name, det, {});
      return { name, text, rumours };
    }
    function rumour(o = {}) {
      const s = roll(T('tsat1.rumour_subject') ? 'tsat1.rumour_subject' : 'generic.rumour');
      const loc = T('tsat1.rumour_location') && !s.children.some(c => c.id === 'tsat1.rumour_location') ? roll('tsat1.rumour_location').text : '';
      const kw = keywords(3, { log: false }).words.join(', ');
      const text = `About ${flatText(s).toLowerCase()}${loc ? ', ' + loc.toLowerCase() : ''}. Keywords: ${kw}.`;
      if (o.log !== false) { add('rumour', 'Rumour', text); thread('clue', 'Rumour: ' + kw.split(',')[0], text, {}); }
      return { text };
    }
    function skillChallenge(o = {}) { const r = roll(T('tsat2.skill') ? 'tsat2.skill' : 'generic.challenge'); if (o.log !== false) logRoll('challenge', 'Skill challenge', r); return r; }

    // ---- MONSTER MINDS (TSAT1 ch.15, TSAT2 ch.5-1) ----
    // intention for one creature (rolled once, on spawn)
    function intention(c, o = {}) {
      const key = String(c.id ?? c.name);
      if (st.minds[key] && !o.reroll) return st.minds[key];
      const r = roll(T('tsat1.intention') ? 'tsat1.intention' : 'generic.intention', { boss: !!o.boss });
      const m = { id: key, name: c.name, tag: r.meta.tag || 'attack', text: r.text, boss: !!o.boss, roll: r.value, maxHp: c.maxHp || c.hp, damageTaken: 0, roundDamage: 0, fled: false, surrendered: false };
      // The adventure wins over the table: a creature it calls fearless (fights to the death) never rolls up as fleeing, wary or hanging back.
      if ((o.fearless || c.fearless) && ['flee', 'curious', 'stalk', 'ranged'].includes(m.tag)) { m.tag = 'attack'; m.text = 'Fights to the death (the adventure says so).'; }
      // "A beast may be befriended" is only for beasts
      if (c.type && !/beast/i.test(c.type)) m.text = String(m.text).replace(/\s*A beast may be befriended[^.]*\.?/i, '');
      st.minds[key] = m;
      const lab = INTENT_LABEL[m.tag] || m.tag, same = String(r.text || '').toLowerCase().startsWith(String(lab).toLowerCase());     // "Attacks." under the label Attacks: said once
      if (o.log !== false) add('monster', same ? c.name : `${c.name}: ${lab}`, r.text, { mind: m });
      return m;
    }
    function forget(id) { delete st.minds[String(id)]; }
    // X = 20 / total CR (TSAT2), capped at 20 so a lone CR 1/4 monster doesn't go berserk on the first hit
    function menaceX(enemies) { const crs = (enemies || []).reduce((a, e) => a + (E.rules ? E.rules.crValue(e.cr ?? 0) : +(e.cr || 0)), 0) || 1; return Math.max(1, Math.min(20, Math.floor(20 / crs))); }
    function startCombat(enemies = []) { st.combat = { round: 1, menace: 0, x: menaceX(enemies), reinforced: false, ids: enemies.map(e => String(e.id)) }; enemies.forEach(e => intention(e, { boss: !!e.boss, log: true })); return st.combat; }
    function endCombat() { const c = st.combat; st.combat = null; Object.keys(st.minds).forEach(k => { if (!c || c.ids.includes(k)) delete st.minds[k]; }); return c; }
    // call when a monster takes damage (from the party)
    function monsterHurt(c, amount, killed) {
      const m = st.minds[String(c.id ?? c.name)] || intention(c, { log: false });
      m.damageTaken += amount; m.roundDamage += amount;
      if (st.combat) st.combat.menace += st.combat.x * (killed ? 2 : 1);
      save();
    }
    function newRound() { if (st.combat) st.combat.round++; Object.values(st.minds).forEach(m => m.roundDamage = 0); }
    // Decide what a monster does on its turn. ctx: { hp, maxHp, engaged (a hero within 5 ft), humanoid, hasRanged, attacks:[{name,avg,ranged,recharge}], targets:[{id,name,hp,maxHp}], allies }
    // Returns { action: 'attack'|'flee'|'surrender'|'dodge'|'hold'|'ready', attackIndex, targetId, text }
    function monsterTurn(c, ctx = {}) {
      const m = st.minds[String(c.id ?? c.name)] || intention(c, { log: false });
      const hp = ctx.hp ?? c.hp, max = ctx.maxHp ?? c.maxHp ?? m.maxHp ?? hp;
      const pct = max ? hp / max : 1;
      const attacks = ctx.attacks || [];
      const strongest = attacks.length ? attacks.reduce((b, a, i) => (a.avg || 0) > (attacks[b].avg || 0) ? i : b, 0) : 0;
      const secondary = attacks.length > 1 ? attacks.map((a, i) => i).filter(i => i !== strongest).sort((a, b) => (attacks[b].avg || 0) - (attacks[a].avg || 0))[0] : strongest;
      const ranged = attacks.findIndex(a => a.ranged);
      const targets = (ctx.targets || []).filter(t => t.hp > 0);
      const weakest = targets.slice().sort((a, b) => a.hp / (a.maxHp || 1) - b.hp / (b.maxHp || 1))[0];
      const randomT = targets.length ? targets[d(targets.length) - 1] : null;
      const plan = { action: 'attack', attackIndex: strongest, targetId: randomT && randomT.id, why: '' };
      planAttacks = attacks;
      standFirm = ctx.fearless ? (c2, m2) => { plan.why = 'fearless, fights on'; m2.lastTarget = plan.targetId; return finish(plan, c2, m2); } : null;
      if (ctx.fearless) { delete m.fled; delete m.surrendered; }
      const humanoid = ctx.humanoid ?? /humanoid/i.test(c.type || '');
      const source = settings.tactics;
      const menace = st.combat ? st.combat.menace : 0;
      // standing intention first
      if (m.fled || m.surrendered) return { action: 'hold', text: `${c.name} has ${m.fled ? 'fled' : 'surrendered'}.` };
      // An intention to flee is carried out on its first turn, whichever round that is (it may have joined late, or lost
      // its first turn to a condition): the label on its card and what it does must agree.
      if (m.tag === 'flee') return flee(m, c, 'Scared witless, it runs.');
      if (m.tag === 'ranged' && ranged >= 0) { plan.attackIndex = ranged; plan.why = 'keeps its distance'; }
      if (m.tag === 'capture') { plan.nonlethal = true; plan.why = 'wants you alive'; }
      if (m.tag === 'enraged' || m.tag === 'territorial') { plan.targetId = (targets.find(t => t.id === m.lastTarget) || randomT || {}).id; plan.why = m.tag; }
      if (m.tag === 'stalk' && weakest && pct >= 1 && !ctx.engaged && weakest.hp / (weakest.maxHp || 1) > 0.5 && (st.combat?.round || 1) <= 2) return { action: 'hold', stalk: true, text: `${c.name} circles at a distance, watching for weakness.` };
      if (m.tag === 'stalk' && weakest) { plan.targetId = weakest.id; plan.why = 'strikes the weakest'; }
      // morale (always on): below 50% after heavy damage
      if (settings.morale && pct < 0.2 && humanoid && !m.boss && d(100) <= 50) return surrender(m, c);
      if (settings.morale && pct < 0.5 && !m.boss && m.tag !== 'enraged' && m.tag !== 'protect' && m.roundDamage >= max * 0.25) {
        const save = d(20) + Math.floor(((c.abilities?.wis ?? 10) - 10) / 2); const dc = 10 + (ctx.partyIntimidation || 0);
        if (save < dc) return flee(m, c, `Morale breaks (WIS ${save} vs DC ${dc}).`);
      }
      if (source === 'engine') { m.lastTarget = plan.targetId; return finish(plan, c, m); }
      if (source === 'oracle') {
        const q = ask(`Does ${c.name} press the attack?`, pct < 0.5 ? 'unlikely' : 'likely', { log: false });
        if (/^No, and/.test(q.answer)) return flee(m, c, 'The oracle says it breaks and runs.');
        if (/^No/.test(q.answer)) return { action: 'dodge', text: `${c.name} hangs back defensively (Dodge). [${q.answer}]` };
        if (/and/.test(q.answer)) { plan.attackIndex = strongest; plan.why = 'all-out'; }
        return finish(plan, c, m);
      }
      // Toolbox AI: TSAT2 Random Monster AI with Menace, and the TSAT1 reaction table every other round
      const useReaction = T('tsat1.reaction') && (st.combat?.round || 1) % 2 === 0;
      if (useReaction) {
        const r = roll('tsat1.reaction', { boss: m.boss }); const tag = r.meta.tag;
        if (tag === 'fleeIfHalf' && pct < 0.5) return flee(m, c, 'Below half health, it flees.');
        if (tag === 'busy' && (st.combat?.round || 1) <= 1) return { action: 'hold', text: `${c.name} is busy with something else and ignores you for now.` };
        if (tag === 'reinforce' && st.combat && !st.combat.reinforced) { st.combat.reinforced = true; const v = d(100); if (v <= 10) return { action: 'attack', attackIndex: strongest, targetId: plan.targetId, reinforce: { name: c.name, monster: c.monster, inRounds: 2 }, text: `${c.name} roars for help! Another one will arrive in two rounds.` }; }
        if (tag === 'hitAndRun') plan.why = 'hit and run';
        if (tag === 'main') plan.attackIndex = strongest;
        if (tag === 'recharge') plan.recharge = true;
      }
      const ai = roll(T('tsat2.monster_ai') ? 'tsat2.monster_ai' : 'generic.monster_ai', { mod: menace });
      const tag = ai.meta.tag;
      plan.aiRoll = ai.value;
      if (tag === 'secondary') { plan.attackIndex = secondary; plan.why = 'secondary attack'; }
      if (tag === 'powerful') { plan.attackIndex = strongest; plan.why = 'its most powerful attack'; plan.recharge = true; }
      if (tag === 'nearest') { plan.attackIndex = strongest; }
      if (tag === 'rangedOrDodge') { if (ranged >= 0) { plan.attackIndex = ranged; plan.why = 'backs off and fires'; } else return { action: 'dodge', text: `${c.name} takes the Dodge action. (AI ${ai.value})` }; }
      if (tag === 'shoveHelp' && (ctx.allies || 0) > 0 && d(2) === 1) return { action: 'help', targetId: plan.targetId, text: `${c.name} tries to shove its target prone so an ally can strike. (AI ${ai.value})` };
      if (tag === 'flee30') { if (menace >= 30) return flee(m, c, `Menace ${menace}: it Dashes away.`); if (ranged >= 0) { plan.attackIndex = ranged; plan.why = 'falls back and fires'; } else return { action: 'hold', text: `${c.name} holds its action, wary. (AI ${ai.value})` }; }
      if (tag === 'surrender') { if (humanoid && pct < 0.2) return surrender(m, c); if (pct < 0.5 && !m.boss) return flee(m, c, `Badly hurt (AI ${ai.value}), it flees.`); if (ranged >= 0) { plan.attackIndex = ranged; plan.why = 'takes cover and fires'; } }
      m.lastTarget = plan.targetId;
      return finish(plan, c, m, ai.value);
    }
    // An intention that says it stays away (Flees, Curious, Ranged harasser) no longer holds once the creature attacks:
    // the mind is updated, so its card stops promising what it is not doing.
    const DRIFT = { flee: 'It does not run after all: it fights.', curious: 'Its curiosity is over: it attacks.', ranged: 'Nothing to shoot with: it closes in and attacks.' };
    let planAttacks = [];
    function settle(plan, m) {
      if (!m || plan.action !== 'attack' || !DRIFT[m.tag]) return;
      if (m.tag === 'ranged' && (planAttacks[plan.attackIndex || 0] || {}).ranged) return;      // it is shooting, as it meant to
      m.was = m.tag; m.text = DRIFT[m.tag]; m.tag = 'attack';
    }
    function finish(plan, c, m, aiv) { settle(plan, m); plan.text = `${c.name} attacks${plan.why ? ' (' + plan.why + ')' : ''}${aiv ? ` [AI ${aiv}${st.combat && st.combat.menace ? ', Menace ' + st.combat.menace : ''}]` : ''}.`; save(); return plan; }
    // A fearless creature (ctx.fearless) never flees or surrenders: it carries out its attack instead.
    let standFirm = null;
    function flee(m, c, why) { if (standFirm) return standFirm(c, m); m.fled = true; add('monster', `${c.name} flees!`, why, { id: m.id }); return { action: 'flee', text: `${c.name} flees! ${why}` }; }
    function surrender(m, c) { if (standFirm) return standFirm(c, m); m.surrendered = true; add('monster', `${c.name} surrenders!`, 'Badly wounded, it throws down its weapons and begs for mercy.', { id: m.id }); return { action: 'surrender', text: `${c.name} surrenders!` }; }

    // ---- DUNGEON ORACLE: modules played unspoiled ----
    // module: { id, title, locations: [{ id, name, features: [..], creatures: [{name|monster, count, mobility}], boss: bool, area/map }] }
    function startModule(module, o = {}) {
      const locs = normaliseLocations(module);
      const boss = locs.filter(l => l.boss).map(l => l.id);
      const first = (o.firstIds || []).filter(id => locs.some(l => l.id === id));
      st.module = { id: module.id || module.title, title: module.title || module.name || module.id, deck: locs.filter(l => !l.boss && !first.includes(l.id)).map(l => l.id), first, boss, visited: [], mutations: {}, wanderers: {}, current: null };
      // monsters that may have moved from their keyed location
      const R = T('do.rules') || GENERIC.doRules;
      locs.forEach(l => (l.creatures || []).forEach(cr => {
        const chance = cr.mobility ?? (cr.stationary ? R.stationaryChance : R.mobileChance);
        const v = d(100); if (v <= chance) st.module.wanderers[`${l.id}:${cr.name || cr.monster}`] = { from: l.id, name: cr.name || cr.monster, monster: cr.monster, count: cr.count || 1, chance: R.wanderChance, found: false };
      }));
      const moved = Object.values(st.module.wanderers);
      const text = `${locs.length} locations; the boss area is kept for last. Rooms are visited in a random order and may change as you enter.${moved.length ? ` ${moved.length} group${moved.length > 1 ? 's' : ''} of creatures have moved from where the book puts them: ${moved.map(w => w.name).join(', ')} (${R.wanderChance}% to meet them in each new area).` : ''}`;
      add('module', `Dungeon Oracle: ${st.module.title}`, text, { module: st.module });
      return st.module;
    }
    function normaliseLocations(module) {
      const raw = module.locations || module.areas || module.scenes || [];
      return (Array.isArray(raw) ? raw : Object.entries(raw).map(([id, v]) => ({ id, ...v }))).map((l, i) => ({
        id: String(l.id ?? i + 1), name: l.name || l.title || `Area ${l.id ?? i + 1}`, chapter: l.chapter || null,
        boss: !!(l.boss || l.isBoss || l.final || (l.tags || []).some(t => /^(boss|final|climax)$/i.test(t))),
        features: (l.features || l.feature || []).map(f => typeof f === 'string' ? f : (f.name || f.title || '')).filter(Boolean),
        creatures: [].concat(...(l.encounters || []).map(e => e.creatures || []), l.creatures || [], l.monsters || [])
          .map(c => typeof c === 'string' ? { name: c } : { name: c.name || c.ref || c.monster, monster: c.monster || c.slug || c.ref, count: c.count, mobility: c.mobility, stationary: c.stationary })
      }));
    }
    // Draw the next location (or a given one), mutate its features, check wanderers, roll spawn distance.
    function enterLocation(module, o = {}) {
      if (!st.module) startModule(module);
      const md = st.module; const locs = normaliseLocations(module); const R = T('do.rules') || GENERIC.doRules;
      let id = o.id;
      if (!id) {
        if (md.first.length) id = md.first.shift();
        else if (md.deck.length) id = md.deck.splice(d(md.deck.length) - 1, 1)[0];
        else if (md.boss.length) id = md.boss.shift();
      } else { md.deck = md.deck.filter(x => x !== id); md.first = md.first.filter(x => x !== id); }
      const loc = locs.find(l => l.id === String(id));
      if (!loc) { add('module', 'Module complete', 'Every location has been visited.'); return null; }
      md.current = loc.id; if (!md.visited.includes(loc.id)) md.visited.push(loc.id);
      const lines = [];
      const muts = (loc.features || []).map(f => { const v = d(R.featureDie); if (v >= R.featureChange) { const kw = keywords(1, { log: false }).words[0]; return { feature: f, keyword: kw, roll: v }; } return { feature: f, roll: v }; });
      md.mutations[loc.id] = muts;
      muts.forEach(m => lines.push(m.keyword ? `• ${m.feature}: changed (keyword: ${m.keyword})` : `• ${m.feature}: as written`));
      const here = []; const gone = [];
      (loc.creatures || []).forEach(cr => { const w = md.wanderers[`${loc.id}:${cr.name || cr.monster}`]; if (w && !w.found) gone.push(cr.name || cr.monster); else here.push(cr); });
      if (gone.length) lines.push(`Missing from here (they have moved): ${gone.join(', ')}.`);
      Object.values(md.wanderers).filter(w => !w.found && w.from !== loc.id).forEach(w => { const v = d(100); if (v <= w.chance) { w.found = true; here.push({ name: w.name, monster: w.monster, count: w.count, wandered: true }); lines.push(`${w.name} has wandered here from area ${w.from}! (d100 ${v})`); } });
      const spawn = here.map(cr => ({ ...cr, distance: d(R.spawnDie) }));
      if (spawn.length) lines.push('Creatures: ' + spawn.map(s => `${s.count > 1 ? s.count + '× ' : ''}${s.name} ${s.distance * 5} ft away`).join(', ') + '.');
      if (loc.boss) { const kw = keywords(2, { log: false }).words; lines.push(`Boss area. Has the boss changed? Keywords: ${kw.join(', ')}.`); }
      if (o.event !== false && d(100) <= (settings.eventChance || 15)) { const ev = randomEvent({ env: 'dungeon', log: false }).result; lines.push(`Random event: ${flatText(ev)}`); }
      const left = md.deck.length + md.first.length + md.boss.length;
      const entry = add('module', `${loc.name}${loc.boss ? ' (boss)' : ''}`, lines.join('\n') || 'Nothing unusual.', { location: loc.id, mutations: muts, spawn, left });
      st.world.place = loc.name;
      return { location: loc, mutations: muts, spawn, entry, left };
    }
    // "Location randomisation" helper from the Dungeon Oracle: how to roll for N locations
    function locationDie(n) { const dice = [4, 6, 8, 10, 12, 20, 100]; const s = dice.find(x => x >= n) || 100; return { die: `d${s}`, ignoreAbove: n < s ? n : null }; }

    // ---- THREADS ----
    function thread(kind, name, notes = '', data = {}) {
      let t = st.threads.find(t => t.kind === kind && t.name.toLowerCase() === String(name).toLowerCase());
      if (t) { if (notes) t.notes = (t.notes ? t.notes + '\n' : '') + notes; t.updated = now(); }
      else { t = { id: 't' + (++st.seq), kind, name, notes, data: plain(data) || {}, status: 'open', created: now(), updated: now(), day: st.world.day }; st.threads.push(t); }
      save(); listeners.forEach(fn => { try { fn(null, api); } catch (e) {} });
      return t;
    }
    function updateThread(id, patch) { const t = st.threads.find(t => t.id === id); if (t) { Object.assign(t, plain(patch), { updated: now() }); save(); listeners.forEach(fn => { try { fn(null, api); } catch (e) {} }); } return t; }
    function removeThread(id) { st.threads = st.threads.filter(t => t.id !== id); save(); listeners.forEach(fn => { try { fn(null, api); } catch (e) {} }); }
    // a random open thread (Mythic-style "which thread does this event touch?")
    function randomThread(kind) { const open = st.threads.filter(t => t.status === 'open' && (!kind || t.kind === kind)); return open.length ? open[d(open.length) - 1] : null; }
    function recap(n = 8) {
      const recent = st.journal.filter(e => !['keyword', 'monster', 'check', 'chapter'].includes(e.kind)).slice(-n);
      const story = st.journal.filter(e => e.kind === 'chapter').slice(-1)[0];
      if (story) recent.unshift(story);
      const open = st.threads.filter(t => t.status === 'open');
      return { recent, open, text: `Previously… ${recent.map(e => `${e.title}${e.text ? ': ' + e.text.split('\n')[0].slice(0, 140) : ''}`).join(' · ')}${open.length ? `\nOpen threads: ${open.map(t => t.name).join(', ')}` : ''}` };
    }
    function note(title, text, kind = 'note') { return add(kind, title, text); }

    // ---- CHAPTER UPKEEP: keep long campaigns lean ----
    // Folds everything but the last `keep` entries into one "Story so far" entry, archives closed threads,
    // and clears combat minds, the dungeon crawl and the Dungeon Oracle deck. Earlier summaries are kept.
    let compacting = false;
    function compact(o = {}) {
      const keep = o.keep ?? 20;
      const old = st.journal.slice(0, Math.max(0, st.journal.length - keep)).filter(e => e.kind !== 'chapter');
      const kept = st.journal.slice(Math.max(0, st.journal.length - keep));
      const prior = st.journal.slice(0, Math.max(0, st.journal.length - keep)).filter(e => e.kind === 'chapter');
      const closed = st.threads.filter(t => t.status !== 'open');
      if (!old.length && !closed.length && !o.force) return null;
      const by = k => old.filter(e => e.kind === k);
      const names = list => [...new Set(list.map(e => e.title))];
      const lines = [];
      const days = old.length ? [old[0].day, old[old.length - 1].day] : null;
      if (days) lines.push(`${days[0] === days[1] ? 'Day ' + days[0] : `Days ${days[0]}–${days[1]}`}${o.title ? ' · ' + o.title : ''}.`);
      const quests = names(by('quest')); if (quests.length) lines.push(`Quests: ${quests.join(', ')}.`);
      const npcs = names(by('npc')); if (npcs.length) lines.push(`People met: ${npcs.join(', ')}.`);
      const places = [...new Set(old.map(e => e.place).filter(Boolean))]; if (places.length) lines.push(`Places: ${places.slice(-12).join(', ')}.`);
      const villains = names(by('villain')); if (villains.length) lines.push(`Villains: ${villains.join(', ')}.`);
      const or = by('oracle'); if (or.length) lines.push(`The oracle answered ${or.length} question${or.length === 1 ? '' : 's'}; the last: ${or.slice(-3).map(e => `${e.title} ${(e.data && e.data.answer) || e.text}`).join(' · ')}.`);
      const notes = by('note').map(e => e.text).filter(Boolean); if (notes.length) lines.push(`Your notes: ${notes.slice(-5).join(' · ')}.`);
      if (closed.length) lines.push(`Finished threads: ${closed.map(t => t.name).join(', ')}.`);
      st.archive = (st.archive || []).concat(closed.map(t => ({ kind: t.kind, name: t.name, day: t.day }))).slice(-500);
      st.threads = st.threads.filter(t => t.status === 'open');
      st.minds = {}; st.combat = null; if (o.chapterEnd) { st.dungeon = null; st.module = null; st.pendingArea = null; }
      const summary = { id: 'j' + (++st.seq), kind: 'chapter', title: `Story so far${o.title ? ': ' + o.title : ''}`, text: lines.join('\n') || 'Nothing to report.', data: { entries: old.length, threads: closed.length }, at: now(), day: st.world.day, time: st.world.time, place: st.world.place || '' };
      st.journal = prior.concat(old.length || closed.length ? [summary] : [], kept);
      save();
      compacting = true;
      try { if (!o.quiet && opts.sink) opts.sink(summary); listeners.forEach(fn => { try { fn(o.quiet ? null : summary, api); } catch (e) { /* ignore */ } }); } finally { compacting = false; }
      return summary;
    }

    // ---- Scene check (Mythic-like): when a scene starts, does something else happen? ----
    function sceneCheck(o = {}) {
      const v = d(10); const out = { roll: v };
      if (v <= (settings.sceneChaos || 3)) {
        if (v % 2) { out.kind = 'altered'; out.text = `The scene is not quite as expected. Keywords: ${keywords(2, { log: false }).words.join(', ')}.`; }
        else { out.kind = 'interrupted'; out.result = randomEvent({ log: false }).result; out.text = `Interrupted! ${flatText(out.result)}`; }
      } else { out.kind = 'expected'; out.text = 'The scene goes as expected.'; }
      const th = randomThread(); if (th && out.kind !== 'expected') out.text += ` It ties into: ${th.name}.`;
      add('scene', o.title || 'New scene', out.text, out);
      return out;
    }

    const api = {
      VERSION, state: st, settings, LIKELIHOOD, ENV_MONSTERS, hasPrivate,
      setHost(h) { host = h || {}; }, on(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
      getState() { save(); return JSON.parse(JSON.stringify(st)); }, toJSON() { save(); return st; },
      tables: allTables, table: T, oracles: allOracles,
      roll, logRoll: (id, o = {}) => { const r = roll(id, o); add(o.kind || 'roll', o.title || r.name, flatText(r), { result: r }); return r; }, flatText, findActions,
      ask, keywords, likelihoodFromCheck, npcReaction,
      randomEvent, encounterRoll, notice, buildEncounter, sceneCheck,
      npc, quest, villain, rumour, tavern, skillChallenge,
      weather, travelDay, campNight, fate,
      explore, dungeonStart, dungeonStep, caveStep, cityStep,
      intention, forget, startCombat, endCombat, monsterHurt, newRound, monsterTurn, mind: id => st.minds[String(id)],
      // the creature attacked (a turn rolled by hand, or the sheet's own tactics): an intention to stay away is over
      attacked: (id, ranged) => { const m = st.minds[String(id)]; if (!m) return false; const was = m.tag; planAttacks = [{ ranged: !!ranged }]; settle({ action: 'attack', attackIndex: 0 }, m); if (m.tag !== was) save(); return m.tag !== was; },
      startModule, enterLocation, locationDie, normaliseLocations,
      thread, updateThread, removeThread, randomThread, recap, note, add, compact,
      tier: () => tierOf(avgLevel()), partyLevels,
    };
    return api;
  }

  const INTENT_LABEL = { flee: 'Flees', curious: 'Curious', stalk: 'Stalking', ranged: 'Ranged harasser', capture: 'Wants you alive', alert: 'On guard', attack: 'Attacks', territorial: 'Territorial', protect: 'Protecting something', enraged: 'Enraged' };
  const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const pick = (o, keys) => keys.reduce((a, k) => (o[k] !== undefined ? (a[k] = o[k], a) : a), {});

  function migrate(st, opts) {
    const f = freshState(opts);
    Object.keys(f).forEach(k => { if (st[k] === undefined) st[k] = f[k]; });
    Object.keys(f.settings).forEach(k => { if (st.settings[k] === undefined) st.settings[k] = f.settings[k]; });
    Object.keys(f.world).forEach(k => { if (st.world[k] === undefined) st.world[k] = f.world[k]; });
    return st;
  }
  function freshState(opts) {
    return {
      version: 1, seed: opts.seed ?? `solo-${Date.now()}`, seq: 0,
      settings: Object.assign({ oracle: 'tsat2', keywordLists: ['kw.oracle', 'tsat2.keywords', 'tsat1.verbs'], keywordOnTwist: true, tactics: 'toolbox', morale: true, autoIntentions: true, fateRolls: true, eventChance: 15, sceneChaos: 3, playerView: false }, opts.settings || {}),
      world: { day: 1, time: 'morning', season: 'summer', terrain: 'forest', population: 'medium', env: 'wilderness', settlement: 'town', place: '', mode: 'foot', partyLevel: 1 },
      journal: [], threads: [], minds: {}, combat: null, module: null, dungeon: null
    };
  }

  // ------------------------------------------------------------------
  // GENERIC TABLES (my own words; used when no private pack is loaded)
  // ------------------------------------------------------------------
  const R = (...rows) => rows;
  const GENERIC = {
    oracles: {
      generic: { name: 'Oracle (generic)', die: 'd20', mods: { impossible: -6, highly_unlikely: -4, unlikely: -2, possible: 0, likely: 2, highly_likely: 4, certain: 6 },
        results: [[-99, 3, 'No, and…'], [4, 8, 'No'], [9, 10, 'No, but…'], [11, 11, 'Maybe'], [12, 13, 'Yes, but…'], [14, 18, 'Yes'], [19, 99, 'Yes, and…']] },
      npc: { name: 'NPC reaction (generic)', die: 'd20', mods: {}, results: [[-99, 7, 'No'], [8, 13, 'Maybe'], [14, 99, 'Yes']] }
    },
    encRolls: { threshold: 25, wilderness: { low: [2, 1], medium: [4, 2], high: [6, 3] }, urban: { hamlet: [2, 1], village: [4, 2], town: [6, 3], city: [8, 4] }, dungeon: { 'deathly quiet': 1, quiet: 2, 'fairly quiet': 3, active: 4, busy: 5, insane: 6 } },
    camp: { dc: { forest: 8, grassland: 10, hills: 8, desert: 12, swamp: 14, mountain: 14, arctic: 15, coastal: 10, subterranean: 12 } },
    doRules: { featureChange: 11, featureDie: 20, mobileChance: 30, stationaryChance: 15, wanderChance: 30, spawnDie: 12 },
    sixd12: { monsters: [10, 9, 9, 9, 11], clues: [10, 9, 9, 8, 11], npc: [12, 11, 12, 11, 12],
      feature: [[[8, 10, 'feature'], [11, 11, 'two features'], [12, 12, 'trap']], [[6, 10, 'feature'], [11, 12, 'trap']], [[10, 10, 'feature'], [11, 11, 'two features'], [12, 12, 'trap']], [[8, 9, 'feature'], [10, 10, 'two features'], [11, 12, 'trap']], [[9, 10, 'feature'], [11, 11, 'two features'], [12, 12, 'trap']]],
      treasure: [{ none: [[10, 12, 'mundane item']], enemies: [[11, 12, 'individual treasure']] }, { none: [[7, 9, 'mundane item']], enemies: [[9, 11, 'individual treasure'], [12, 12, 'hoard']] }, { none: [[12, 12, 'hoard']], enemies: [[10, 11, 'individual treasure'], [12, 12, 'hoard']] }, { none: [], enemies: [[9, 10, 'individual treasure'], [11, 12, 'hoard']] }, { none: [], enemies: [[11, 12, 'individual treasure']] }],
      event: [[[8, 8, 'random event'], [11, 12, 'skill challenge']], [[7, 9, 'random event'], [10, 12, 'skill challenge']], [[9, 10, 'random event'], [11, 12, 'skill challenge']], [[8, 9, 'random event'], [10, 12, 'skill challenge']], [[11, 11, 'random event'], [12, 12, 'skill challenge']]] },
    weather: ['Clear and bright', 'Overcast', 'Light rain', 'Heavy rain', 'Fog', 'Windy', 'Hot and still', 'Cold snap', 'Thunderstorm', 'Mild and pleasant'],
    npc: { race: ['Human', 'Human', 'Human', 'Halfling', 'Dwarf', 'Elf', 'Half-elf', 'Gnome', 'Half-orc', 'Tiefling', 'Dragonborn', 'Goliath'],
      job: ['farmer', 'merchant', 'guard', 'priest', 'smith', 'hunter', 'sailor', 'scholar', 'thief', 'innkeeper', 'noble', 'beggar', 'soldier', 'healer', 'bard', 'adventurer'],
      mood: ['Friendly', 'Suspicious', 'Nervous', 'Cheerful', 'Grumpy', 'Secretive', 'Proud', 'Talkative', 'Weary', 'Greedy', 'Brave', 'Shy'],
      wealth: ['Poor', 'Modest', 'Comfortable', 'Wealthy'] },
    names: { first: ['Aldric', 'Bryn', 'Cora', 'Dain', 'Elsa', 'Fenn', 'Gwen', 'Hale', 'Isla', 'Joss', 'Kael', 'Lira', 'Mira', 'Nell', 'Orin', 'Pell', 'Quinn', 'Rowan', 'Sela', 'Tamsin', 'Ulric', 'Vesna', 'Wren', 'Yara', 'Zed'],
      last: ['Ashdown', 'Brightwater', 'Coldbrook', 'Dunmore', 'Emberly', 'Fairweather', 'Greaves', 'Hollow', 'Ironside', 'Kettle', 'Larkspur', 'Marsh', 'Nettle', 'Oakes', 'Pike', 'Rook', 'Stone', 'Thorne', 'Underhill', 'Vale', 'Whitlock'] },
    tables: {
      'generic.keywords': { name: 'Keywords (generic)', list: ['Ambush', 'Betrayal', 'Bridge', 'Burden', 'Cage', 'Chase', 'Coin', 'Crown', 'Curse', 'Darkness', 'Debt', 'Disguise', 'Door', 'Dream', 'Echo', 'Feast', 'Fire', 'Flood', 'Fog', 'Gift', 'Grave', 'Guard', 'Hunger', 'Idol', 'Illness', 'Key', 'Ladder', 'Letter', 'Light', 'Lost', 'Map', 'Mask', 'Message', 'Mirror', 'Mist', 'Oath', 'Omen', 'Orphan', 'Password', 'Plague', 'Poison', 'Portal', 'Prisoner', 'Promise', 'Race', 'Ransom', 'Relic', 'Ritual', 'Rival', 'Ruin', 'Rumour', 'Sacrifice', 'Secret', 'Shadow', 'Ship', 'Smoke', 'Song', 'Spy', 'Storm', 'Stranger', 'Thief', 'Throne', 'Tower', 'Trade', 'Trap', 'Treasure', 'Truce', 'Tunnel', 'Vow', 'Wager', 'War', 'Warning', 'Water', 'Wedding', 'Well', 'Wound'] },
      'generic.difficulty': { name: 'Difficulty', die: 'd20', rows: R([1, 10, 'Easy'], [11, 15, 'Medium'], [16, 18, 'Hard'], [19, 20, 'Deadly']) },
      'generic.notice': { name: 'Noticed', die: 'd20', rows: R([1, 9, 'Something small and odd lies here.'], [10, 18, 'A feature of the place stands out.'], [19, 20, 'Something happens!', { roll: '@event' }]) },
      'generic.enc.wilderness': { name: 'Wilderness encounter (generic)', die: 'd20', rows: R([1, 2, 'Tracks cross your path: something big passed recently.'], [3, 4, 'A traveller who needs help.', {}], [5, 6, 'An abandoned camp, still warm.'], [7, 8, 'Weather turns suddenly.'], [9, 10, 'A merchant caravan.'], [11, 12, 'Ruins half hidden by growth.'], [13, 14, 'A wounded animal.'], [15, 16, 'Bandits demand a toll.'], [17, 18, 'Monster: medium encounter.', { encounter: 'medium' }], [19, 20, 'Monster: hard encounter.', { encounter: 'hard' }]) },
      'generic.enc.urban': { name: 'Urban encounter (generic)', die: 'd20', rows: R([1, 3, 'A pickpocket brushes past you.'], [4, 6, 'A street preacher warns of doom.'], [7, 9, 'A brawl spills out of a tavern.'], [10, 12, 'A noble\'s procession blocks the road.'], [13, 15, 'Someone mistakes you for someone else.'], [16, 17, 'A desperate NPC asks for help.'], [18, 19, 'The watch questions you.'], [20, 20, 'Toughs jump you in an alley: medium encounter.', { encounter: 'medium' }]) },
      'generic.enc.dungeon': { name: 'Dungeon encounter (generic)', die: 'd20', rows: R([1, 3, 'Distant footsteps, then silence.'], [4, 6, 'A fresh corpse of an adventurer.'], [7, 9, 'Scratched warnings on the wall.'], [10, 12, 'A cold draught from a hidden gap.'], [13, 14, 'A prisoner begs to be freed.'], [15, 16, 'Wandering monsters: easy encounter.', { encounter: 'easy' }], [17, 19, 'Wandering monsters: medium encounter.', { encounter: 'medium' }], [20, 20, 'Something big: hard encounter.', { encounter: 'hard' }]) },
      'generic.intention': { name: 'Monster intention (generic)', die: 'd100', bossBonus: 15, rows: R([1, 5, 'Panics and flees.', { tag: 'flee' }], [6, 12, 'Curious, keeps its distance.', { tag: 'curious' }], [13, 20, 'Stalks you, waiting for weakness.', { tag: 'stalk' }], [21, 28, 'Harasses from range.', { tag: 'ranged' }], [29, 34, 'Wants to take you alive.', { tag: 'capture' }], [35, 75, 'Attacks.', { tag: 'attack' }], [76, 88, 'Defends its territory.', { tag: 'territorial' }], [89, 999, 'Furious, fights to the death.', { tag: 'enraged' }]) },
      'generic.monster_ai': { name: 'Monster tactics (generic)', die: 'd100', rows: R([1, 40, 'Attacks its target.', { tag: 'attack' }], [41, 60, 'Uses its best attack.', { tag: 'powerful' }], [61, 75, 'Uses a secondary attack.', { tag: 'secondary' }], [76, 88, 'Backs off and fires, or Dodges.', { tag: 'rangedOrDodge' }], [89, 95, 'Wavers: flees if the fight is going badly.', { tag: 'flee30' }], [96, 999, 'Surrenders or flees if badly hurt.', { tag: 'surrender' }]) },
      'generic.emotion': { name: 'Mood (generic)', die: 'd20', rows: R([1, 2, 'Hostile (-5)', { mod: -5, emotion: 'Hostile' }], [3, 5, 'Suspicious (-3)', { mod: -3, emotion: 'Suspicious' }], [6, 8, 'Wary (-1)', { mod: -1, emotion: 'Wary' }], [9, 13, 'Neutral (0)', { mod: 0, emotion: 'Neutral' }], [14, 16, 'Curious (+1)', { mod: 1, emotion: 'Curious' }], [17, 19, 'Friendly (+3)', { mod: 3, emotion: 'Friendly' }], [20, 20, 'Delighted (+5)', { mod: 5, emotion: 'Delighted' }]) },
      'generic.quest': { name: 'Quest (generic)', die: 'd12', rows: R([1, 1, 'Someone has been taken → Rescue'], [2, 2, 'Something precious was stolen → Recover it'], [3, 3, 'A monster threatens the area → Hunt it'], [4, 4, 'A message must get through → Deliver it'], [5, 5, 'Ruins have been uncovered → Explore'], [6, 6, 'A curse spreads → Lift it'], [7, 7, 'A traitor hides among friends → Expose them'], [8, 8, 'A caravan needs protection → Escort it'], [9, 9, 'An old debt is called in → Repay it'], [10, 10, 'A rival seeks the same prize → Get there first'], [11, 11, 'A village is cut off → Break the siege'], [12, 12, 'A strange omen appears → Investigate']) },
      'generic.monster_type': { name: 'Creature type', die: 'd12', rows: R([1, 2, 'Beast'], [3, 4, 'Humanoid'], [5, 5, 'Undead'], [6, 6, 'Monstrosity'], [7, 7, 'Fiend'], [8, 8, 'Fey'], [9, 9, 'Giant'], [10, 10, 'Dragon'], [11, 11, 'Aberration'], [12, 12, 'Elemental']) },
      'generic.disturbance': { name: 'Night disturbance', die: 'd6', rows: R([1, 2, 'A noise in the dark, nothing found.'], [3, 3, 'A curious animal.'], [4, 4, 'A lost traveller.', { roll: '@npc' }], [5, 5, 'Thieves after your gear.'], [6, 6, 'A monster: easy encounter.', { encounter: 'easy' }]) },
      'generic.fate': { name: 'Daily fate', die: 'd100', rows: R([1, 2, 'Bad news from home.'], [3, 96, 'Nothing happens'], [97, 100, 'A stroke of good luck.']) },
      'generic.clue': { name: 'Clue', die: 'd8', rows: R([1, 1, 'Tracks leading away.'], [2, 2, 'A torn scrap of a letter.'], [3, 3, 'A strange symbol scratched nearby.'], [4, 4, 'A dropped tool or weapon.'], [5, 5, 'Blood, not long dry.'], [6, 6, 'A smell that does not belong.'], [7, 7, 'A witness who saw something.'], [8, 8, 'A key or token.']) },
      'generic.trap': { name: 'Trap', die: 'd6', rows: R([1, 1, 'Dart trap: DC 12 Dexterity save or 2d4 piercing damage.'], [2, 2, 'Pit: DC 12 Dexterity save or 2d6 bludgeoning damage.'], [3, 3, 'Swinging blade: DC 13 Dexterity save or 2d8 slashing damage.'], [4, 4, 'Poison needle: DC 12 Constitution save or 2d6 poison damage.'], [5, 5, 'Falling net: DC 12 Dexterity save or restrained.'], [6, 6, 'Alarm: something is coming.']) },
      'generic.feature': { name: 'Feature', die: 'd10', rows: R([1, 1, 'Statue'], [2, 2, 'Altar'], [3, 3, 'Old campfire'], [4, 4, 'Collapsed wall'], [5, 5, 'Pool of water'], [6, 6, 'Carvings'], [7, 7, 'Chest'], [8, 8, 'Bones'], [9, 9, 'Strange plants'], [10, 10, 'Hidden alcove']) },
      'generic.event': { name: 'Event', die: 'd6', rows: R([1, 2, 'A sudden opportunity.'], [3, 4, 'A complication.'], [5, 6, 'An obstacle: DC 13 Athletics check to get past.']) },
      'generic.challenge': { name: 'Challenge', die: 'd6', rows: R([1, 1, 'A gap to leap: DC 12 Athletics check.'], [2, 2, 'Slippery ground: DC 12 Acrobatics check or 1d4 bludgeoning damage.'], [3, 3, 'A riddle on a door: DC 13 Intelligence check.'], [4, 4, 'Strange tracks: DC 12 Survival check.'], [5, 5, 'A suspicious stranger: DC 13 Insight check.'], [6, 6, 'Faint whispers: DC 14 Perception check.']) },
      'generic.rumour': { name: 'Rumour subject', die: 'd4', rows: R([1, 1, 'A person', { roll: '@npc' }], [2, 2, 'A creature'], [3, 3, 'A place'], [4, 4, 'A thing']) },
      'generic.size': { name: 'Dungeon size', die: 'd6', rows: R([1, 2, 'Small: 1d6+3 rooms'], [3, 5, 'Medium: 2d6+6 rooms'], [6, 6, 'Large: 3d6+10 rooms']) },
      'generic.dungeon_type': { name: 'Dungeon type', die: 'd6', rows: R([1, 1, 'Lair'], [2, 2, 'Tomb'], [3, 3, 'Ruined keep'], [4, 4, 'Temple'], [5, 5, 'Caves'], [6, 6, 'Mine']) },
    }
  };

  Object.assign(E, { createSolo, solo: { VERSION, GENERIC, LIKELIHOOD, likeLabels, tierOf, INTENT_LABEL } });
})(typeof window !== 'undefined' ? window : globalThis);

// =====================================================================
// ENGINE INTEGRATION (engine.html / any game made with SRDEngine.createGame)
// - a campaign system "solo": oracle, tables, events, NPCs, travel, Dungeon Oracle
//   actions (also LLM tools), event hooks, and a saved slot in the campaign save
// - a tactics policy: Auto monsters follow their intention + the Toolbox AI
// - an Adventure tab panel
// Everything here runs inside dispatch with the game's seeded dice.
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  if (!E.createSolo) return;
  // Load the private table pack next to this file when a page didn't (engine.html only loads solo.js).
  // Not when the book tables are switched off (Rules Browser, 📦 Content: engine/content.js).
  const tablesOn = !(E.content && E.content.enabled) || E.content.enabled('solo/tables-private.js');
  if (typeof document !== 'undefined' && tablesOn && !(root.SoloTables && root.SoloTables.packs && root.SoloTables.packs.bimler)) {
    const me = document.currentScript && document.currentScript.src;
    if (me) { const sc = document.createElement('script'); sc.src = me.replace(/solo\.js(\?.*)?$/, 'tables-private.js'); sc.onerror = () => sc.remove(); document.head.appendChild(sc); }
  }
  const ICON = { oracle: '🔮', keyword: '🗝️', event: '⚡', npc: '🧑', quest: '📜', villain: '😈', travel: '🧭', camp: '⛺', fate: '🌅', explore: '🔦', dungeon: '🏚️', city: '🏙️', rumour: '👂', monster: '👹', module: '🗺️', scene: '🎬', challenge: '🧗', roll: '🎲', note: '📝', chapter: '📖' };
  E.solo.ICON = ICON;
  // One line for the engine log/journal. Oracle answers keep the roll and the twist keywords,
  // which are what you interpret.
  function journalLine(e) {
    const icon = ICON[e.kind] || '🎲'; const d = e.data || {};
    if (e.kind === 'oracle' && d.answer) {
      const kw = (d.children || []).filter(c => c.name === 'Keywords').map(c => c.text).join(' · ');
      const extra = (d.children || []).filter(c => c.name !== 'Keywords').map(c => `${c.name}: ${c.text}`).join(' · ');
      return `${icon} ${e.title} → ${e.text}${d.dice ? ` (${d.dice}${d.likeName ? ', ' + d.likeName : ''})` : ''}${kw ? ` · Keywords: ${kw}` : ''}${extra ? ' · ' + extra : ''}${d.hint ? ' · ' + d.hint : ''}`;
    }
    return `${icon} ${e.title}${e.text ? ': ' + e.text.replace(/\n/g, ' · ') : ''}`;
  }
  E.solo.journalLine = journalLine;
  // A solo instance bound to a campaign-system ctx (state in ctx.data, dice from the game).
  const timeOfDay = h => (h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 21 ? 'evening' : 'night');
  E.solo.timeOfDay = timeOfDay;
  function bound(ctx, host) {
    const s = E.createSolo({ bind: true, state: ctx.data, rng: ctx.rng, journalCap: 300, host, seed: 'engine', clock: () => null,
      sink: e => ctx.journal(journalLine(e), 'solo') });
    // the campaign clock is the one clock: solo entries carry its day and time of day
    const c = ctx.campaign;
    if (c) { const h = c.hours || 0; s.state.world.day = 1 + Math.floor(h / 24); s.state.world.time = timeOfDay(Math.floor(h % 24)); }
    return s;
  }
  function hostFor(ctx) {
    return {
      party: () => ctx.party().map(c => ({ id: c.id, name: c.name, level: c.level || 1 })),
      check: (skill, dc, o = {}) => {
        const pcs = ctx.party().filter(c => c.hp > 0);
        if (!pcs.length || !E.rules) return null;
        const best = pcs.map(c => ({ c, b: E.rules.checkBonus ? E.rules.checkBonus(c, skill) : 0 })).sort((a, b) => b.b - a.b)[0];
        const r = ctx.roll(`1d20${best.b >= 0 ? '+' : ''}${best.b}`);
        return { name: best.c.name, total: r.total };
      }
    };
  }
  const F = (t, req, d) => [t, !!req, d || ''];
  const actions = {
    askOracle:   { desc: 'Solo play: ask the oracle a yes/no question. Likelihood: impossible, highly_unlikely, unlikely, possible, likely, highly_likely, certain.', fields: { question: F('string', true), likelihood: F('string', false, 'default possible'), oracle: F('string', false, 'tsat1, tsat2, alt or generic') } },
    soloKeywords:{ desc: 'Solo play: roll keywords to interpret an open question.', fields: { count: F('integer', false, 'default 2'), question: F('string', false) } },
    soloTable:   { desc: 'Solo play: roll on a solo table by id (see SRDEngine.createSolo().tables()).', fields: { table: F('string', true), mod: F('integer', false) } },
    soloEvent:   { desc: 'Solo play: a random event or encounter for the current environment.', fields: { env: F('string', false, 'wilderness, urban or dungeon') } },
    soloNpc:     { desc: 'Solo play: generate an NPC (race, job, mood toward the party) and track it as a thread.', fields: { name: F('string', false) } },
    soloReaction:{ desc: 'Solo play: does an NPC agree? d20 + NPC emotion modifier + the PC\'s Charisma/skill modifier.', fields: { npc: F('string', false), emotionMod: F('integer', false), pcMod: F('integer', false) } },
    soloQuest:   { desc: 'Solo play: generate a quest hook and track it.', fields: {} },
    soloExplore: { desc: 'Solo play: 6d12 exploration roll for a new area: room, roomSpecial, passage, wild, wildSpecial.', fields: { area: F('string', false) } },
    soloTravel:  { desc: 'Solo play: one travel day (weather, fate, road encounters, camp).', fields: { terrain: F('string', false), population: F('string', false, 'low, medium, high'), season: F('string', false), mode: F('string', false) } },
    soloEncounter:{ desc: 'Solo play: build a level-appropriate encounter from SRD monsters and spawn it.', fields: { difficulty: F('string', false, 'easy, medium, hard, deadly or random'), env: F('string', false), spawn: F('boolean', false, 'default true') } },
    soloNextArea:{ desc: 'Dungeon Oracle: go to a random unvisited scene of this chapter (boss scenes last), with features changed by keywords and wandering monsters.', fields: { chapter: F('string', false) } },
    soloSettings:{ desc: 'Solo play: change settings, e.g. {"oracle":"tsat2","tactics":"toolbox","dungeonOracle":true,"sceneEvents":true}.', fields: { patch: F('object', true) } },
    soloThread:  { desc: 'Solo play: add or update a thread (quest, npc, clue, place).', fields: { kind: F('string', true), name: F('string', true), notes: F('string', false), status: F('string', false, 'open or closed') } },
  };
  const isBoss = c => !!c.boss || /boss|lord|captain|chief|king|queen|ancient|adult/i.test(c.name || '') || !!(c.cr && E.rules && E.rules.crValue(c.cr) >= 5);
  // Intentions go straight onto the live creatures (we're inside dispatch), so the log only shows the solo line.
  function giveIntentions(s, ctx) {
    const st = ctx.state; const foes = Object.values(st.creatures || {}).filter(c => c.side === 'enemy' && c.hp > 0 && !c.dead && !c.intention && !c.gone);
    foes.forEach(c => { const m = s.intention(c, { boss: isBoss(c), fearless: !!c.fearless }); c.intention = m.tag; c.boss = m.boss; });
  }
  function scenesOf(ctx) { try { const ix = ctx.index && ctx.index(); return ix ? Object.values(ix.scenes || {}) : []; } catch (e) { return []; } }
  const handlers = {
    askOracle(a, ctx) { bound(ctx, hostFor(ctx)).ask(a.question, a.likelihood || 'possible', { oracle: a.oracle }); },
    soloKeywords(a, ctx) { bound(ctx).keywords(a.count || 2, { question: a.question }); },
    soloTable(a, ctx) { bound(ctx, hostFor(ctx)).logRoll(a.table, { mod: a.mod || 0 }); },
    soloEvent(a, ctx) { const s = bound(ctx, hostFor(ctx)); s.state.world.env = a.env || s.state.world.env; s.randomEvent({ env: a.env }); },
    soloNpc(a, ctx) { bound(ctx).npc({ name: a.name }); },
    soloReaction(a, ctx) {
      // Free play: the NPC is in a module the campaign uses (a scene pack, the module an old save played)
      const c = ctx.campaign || {}; const mods = [c.module, c.convertedFrom].concat(Object.values(c.packSites || {}).map(x => x.module)).map(id => id && E.MODULES && E.MODULES[id]).filter(Boolean);
      const npc = a.npc && mods.reduce((f, p) => f || (p.npcs || []).find(n => n.id === a.npc), null);
      const att = npc && (((c.npcs || {})[npc.id] || {}).attitude || npc.attitude);
      const mood = a.emotionMod ?? (att === 'friendly' ? 2 : att === 'hostile' ? -4 : 0);
      bound(ctx).npcReaction({ name: npc ? npc.name : a.npc, emotionMod: mood || 0, pcMod: a.pcMod || 0 });
    },
    soloQuest(a, ctx) { bound(ctx).quest(); },
    soloExplore(a, ctx) { bound(ctx, hostFor(ctx)).explore(a.area || 'room'); },
    soloTravel(a, ctx) { bound(ctx, hostFor(ctx)).travelDay(a); },
    soloEncounter(a, ctx) {
      const s = bound(ctx, hostFor(ctx)); const sc = ctx.scene && ctx.scene();
      const enc = s.buildEncounter(a.difficulty || 'random', { env: a.env || (sc && sc.environment) || s.state.world.terrain });
      s.add('event', 'Encounter', enc.text, { encounter: enc });
      if (a.spawn !== false) enc.monsters.forEach(m => ctx.act({ type: 'spawn', monster: m.slug, count: m.count }));
    },
    soloNextArea(a, ctx) {
      const c = ctx.campaign; if (!c) throw new Error('Load a module first (Dungeon Oracle works on module scenes).');
      const s = bound(ctx, hostFor(ctx));
      const chap = a.chapter || c.chapter;
      // a scene pack site (chapter 'pack:<module>:<site>', engine/module.js useScenePack) is only its own areas
      const scenes = scenesOf(ctx).filter(x => !chap || (String(chap).startsWith('pack:') ? x.chapter === chap : !x.chapter || x.chapter === chap));
      const want = `${c.module}:${chap || ''}`, cur = s.state.module;
      if (!cur || cur.id !== want) {
        // one record per site: a dungeon left half done keeps its wandering monsters for when the party comes back
        const kept = s.state.modules = s.state.modules || {}; if (cur) kept[cur.id] = cur;
        if (kept[want]) { s.state.module = kept[want]; delete kept[want]; }
        else s.startModule({ id: want, title: `${(ctx.pack() || {}).title || c.module}${chap ? ' / ' + chap : ''}`, scenes });
      }
      const unseen = id => !(c.visited || {})[id];
      const md = s.state.module; md.deck = md.deck.filter(unseen); md.boss = md.boss.filter(unseen);   // an area walked into another way is not drawn again
      const next = md.first.shift() || (md.deck.length ? md.deck.splice(ctx.roll(`1d${md.deck.length}`).total - 1, 1)[0] : md.boss.shift());
      if (!next) { s.add('module', 'Dungeon Oracle', 'Every area of this chapter has been visited.'); return; }
      s.state.pendingArea = next;
      ctx.act({ type: 'goTo', scene: next, force: true });
    },
    soloSettings(a, ctx) { const s = bound(ctx); Object.assign(s.settings, a.patch || {}); s.add('note', 'Solo settings', JSON.stringify(a.patch)); },
    soloThread(a, ctx) { const s = bound(ctx); const t = s.thread(a.kind, a.name, a.notes || ''); if (a.status) s.updateThread(t.id, { status: a.status }); },
  };
  const on = {
    enterScene(d, ctx) {
      const s = bound(ctx, hostFor(ctx)); const sc = ctx.scene && ctx.scene();
      if (sc && sc.environment) s.state.world.env = sc.environment;
      if (sc) s.state.world.place = sc.title || sc.id;
      // Dungeon Oracle: the scene changes as you enter (only the first time)
      if (s.settings.dungeonOracle && d.first && sc && ctx.campaign) {
        if (!s.state.module) s.startModule({ id: `${ctx.campaign.module}:${ctx.campaign.chapter || ''}`, title: (ctx.pack() || {}).title, scenes: scenesOf(ctx).filter(x => !ctx.campaign.chapter || !x.chapter || x.chapter === ctx.campaign.chapter) });
        s.enterLocation({ scenes: scenesOf(ctx) }, { id: sc.id, event: false });
      }
      if (s.settings.sceneEvents && d.first) s.sceneCheck({ title: `Arriving: ${(sc && sc.title) || d.scene}` });
      s.state.pendingArea = null;
    },
    combatStart(d, ctx) {
      const s = bound(ctx);
      if (!s.settings.autoIntentions) return;
      giveIntentions(s, ctx);
    },
    // encounters fire this before anyone acts, so monsters that win initiative already know what they want
    encounterStart(d, ctx) { const s = bound(ctx); if (s.settings.autoIntentions) giveIntentions(s, ctx); },
    // big time jumps (advanceTime 24, 48, 168…): each day gets weather and the morning fate rolls
    time(d, ctx) {
      const days = Math.min(7, Math.floor((d.hours || 0) / 24)); if (days < 1) return;
      const s = bound(ctx, hostFor(ctx)); if (s.settings.travelFlavour === false) return;
      const lines = [];
      // campaign days, not days of this trip: the jump started on day0
      const day0 = typeof d.total === 'number' ? Math.floor(Math.max(0, d.total - (d.hours || 0)) / 24) + 1 : 0;
      for (let i = 0; i < days; i++) {
        const f = s.settings.fateRolls ? s.fate({ log: false }) : { happened: [] };
        lines.push(`Day ${day0 + i + 1}: ${s.weather()}.${f.happened.length ? ' ' + f.happened.map(x => `${x.who}: ${x.text}`).join('; ') : ''}`);
      }
      s.add('fate', `${days} day${days === 1 ? '' : 's'} pass${days === 1 ? 'es' : ''}`, lines.join('\n'));
    },
    combatEnd(d, ctx) { const s = bound(ctx); s.endCombat(); },
    rest(d, ctx) { const s = bound(ctx, hostFor(ctx)); if (d.kind === 'long' && s.settings.fateRolls) s.fate(); },
    // engine/world.js map travel (travelDays): the world rolls the pack's encounter table; solo adds weather,
    // the morning fate rolls and now and then a non-combat event on the road.
    travelDay(d, ctx) {
      const s = bound(ctx, hostFor(ctx)); const w = s.state.world;
      if (d.terrain) w.terrain = d.terrain; w.env = 'wilderness';
      if (s.settings.travelFlavour === false) return;
      s.add('travel', 'On the road', `Weather: ${s.weather()}.${d.daysLeft ? ` ${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'} to go.` : ''}`, { terrain: d.terrain || null });
      if (s.settings.fateRolls) s.fate();
      if (ctx.roll('1d100').total <= (s.settings.eventChance || 15)) { const id = s.table('tsat1.events.wilderness') ? 'tsat1.events.wilderness' : 'generic.event'; s.logRoll(id, { kind: 'event', title: 'On the road' }); }
    },
  };
  if (E.registerCampaignSystem) {
    E.registerCampaignSystem({ id: 'solo', actions, handlers, on,
      context(ctx) { const s = ctx.data || {}; return { oracle: (s.settings || {}).oracle, openThreads: (s.threads || []).filter(t => t.status === 'open').map(t => `${t.kind}: ${t.name}`), recent: (s.journal || []).slice(-6).map(e => `${e.title}: ${String(e.text).slice(0, 160)}`), dungeonOracle: !!(s.settings || {}).dungeonOracle }; } });
  }

  // ---- tactics policy for Auto monsters (engine games) ----
  function attackList(c) {
    const avg = a => (a.damage || []).filter(x => !x.if && !x.alt).reduce((s, x) => s + (E.dice ? E.dice.average(x.dice) : 0), 0);
    return (c.attacks || []).map(a => ({ name: a.name, avg: avg(a), ranged: /ranged/i.test(a.kind || '') || /bow|javelin|sling|dart|crossbow|spit|ray|bolt/i.test(a.name) }));
  }
  // A monster that flees or surrenders leaves the fight but not the story: the engine's leaveFight keeps it in the scene
  // (a prisoner, or gone) and marks a module NPC captured or fled when the encounter is won.
  const leave = (c, why) => [{ type: 'leaveFight', id: c.id, why }];
  E.solo.policy = function (c, pctx) {
    if (c.kind === 'pc' || c.side === 'party') return null;
    const camp = pctx.campaign; const slot = ((camp && camp.solo) || {}).solo || {};
    const settings = slot.settings || {};
    if (settings.tactics === 'engine') return null;
    const tmp = { settings: Object.assign({}, settings, { tactics: settings.tactics || 'toolbox', morale: settings.morale !== false }), minds: {}, combat: { round: pctx.round || 1, menace: 0, x: 1, ids: [] }, world: {}, journal: [], threads: [] };
    const all = [c, ...(pctx.allies || [])];
    const x = Math.max(1, Math.min(20, Math.floor(20 / (all.reduce((a, m) => a + (E.rules ? E.rules.crValue(m.cr || 0) : 0), 0) || 1))));
    tmp.combat.menace = all.reduce((a, m) => a + (m.hp < m.maxHp ? x : 0), 0);
    const rng = { die: n => pctx.roll(`1d${n}`), next: () => (pctx.roll('1d1000') - 1) / 1000 };
    const s = E.createSolo({ bind: true, state: tmp, rng });
    // The engine fires combatStart after the first Auto turns, so a monster may act before it has an intention: roll it now and save it.
    const pre = [];
    if (c.intention) tmp.minds[String(c.id)] = { id: String(c.id), name: c.name, tag: c.intention, boss: !!c.boss, maxHp: c.maxHp, damageTaken: c.maxHp - c.hp, roundDamage: 0 };
    else if (settings.autoIntentions !== false) { const m = s.intention(c, { log: false, boss: isBoss(c), fearless: !!c.fearless }); pre.push({ type: 'updateCreature', id: c.id, patch: { intention: m.tag, boss: m.boss } }, { type: 'note', text: `🧠 ${c.name} intends: ${E.solo.INTENT_LABEL[m.tag] || m.tag}.` }); }
    else s.intention(c, { log: false });
    const done = list => (list ? pre.concat(list) : pre.length ? pre : null);
    if (c.gone) return null;
    if (c.surrendered) return [{ type: 'note', text: `${c.name} stays down, hands raised.` }];
    if (c.intention === 'fled' || c.intention === 'surrendered' || c.fled) return done(leave(c, c.intention === 'surrendered' ? 'surrendered' : 'fled'));
    const atks = attackList(c);
    const plan = s.monsterTurn(c, { hp: c.hp, maxHp: c.maxHp, attacks: atks, targets: (pctx.foes || []).filter(f => !(pctx.restrictions && (pctx.restrictions.cantAttack || []).includes(f.id))).map(f => ({ id: f.id, name: f.name, hp: f.hp, maxHp: f.maxHp })), allies: (pctx.allies || []).length, humanoid: /humanoid/i.test(c.type || ''), fearless: !!c.fearless });
    const note = { type: 'note', text: `🧠 ${plan.text}` };
    // the intention moved on (a curious creature attacked, a fearless one did not run): keep the creature's own label in step
    { const now = (tmp.minds[String(c.id)] || {}).tag; if (c.intention && now && now !== c.intention && plan.action === 'attack') pre.push({ type: 'updateCreature', id: c.id, patch: { intention: now } }); }
    if (plan.action === 'flee') return done([note, ...leave(c, 'fled')]);
    if (plan.action === 'surrender') return done([note, ...leave(c, 'surrendered')]);
    if (plan.action === 'dodge') return done([note, { type: 'takeAction', action: 'dodge' }]);
    if (plan.action === 'hold') return done([note, { type: 'note', text: `${c.name} holds.` }]);
    if (plan.action === 'help') {
      // Toolbox "shove so an ally can strike": a real Shove (2024): Str or Dex save vs 8 + Str + PB, prone on a failure
      const t = (pctx.foes || []).find(f => f.id === plan.targetId) || (pctx.foes || [])[0];
      if (!t || (t.conditions || {}).prone || /huge|gargantuan/i.test(t.size || '') && !/huge|gargantuan/i.test(c.size || '')) return done(null);
      const R = E.rules; const dc = 8 + R.abilityMod(c, 'str') + (c.pb || 2);
      const ab = R.saveBonus(t, 'str') >= R.saveBonus(t, 'dex') ? 'str' : 'dex'; const bonus = R.saveBonus(t, ab);
      const roll = pctx.roll('1d20'); const ok = roll + bonus >= dc;
      const text = `🤼 ${c.name} shoves ${t.name} so an ally can strike: ${ab.toUpperCase()} save d20 ${roll} ${bonus >= 0 ? '+' : '−'} ${Math.abs(bonus)} = ${roll + bonus} vs DC ${dc}: ${ok ? 'stays standing' : 'knocked Prone'}.`;
      return done([{ type: 'note', text }].concat(ok ? [] : [{ type: 'condition', target: t.id, condition: 'prone', source: c.id }]));
    }
    if (plan.action === 'attack' && plan.targetId) {
      const multi = (c.actions || []).find(a => /^multiattack/i.test(a.name));
      const atk = atks[plan.attackIndex] || atks[0];
      if (!atk && !multi) return done(null);
      if (multi && (!atk || !atk.ranged || plan.why === '')) return done([note, { type: 'monsterAction', action: multi.name, targets: [plan.targetId] }]);
      return done([note, Object.assign({ type: 'attack', target: plan.targetId, attack: atk.name }, plan.nonlethal && !atk.ranged ? { nonlethal: true } : {})]);
    }
    return done(null);
  };
  if (!E.tacticsPolicy) E.tacticsPolicy = E.solo.policy;

  // ---- Adventure tab panel (engine.html) ----
  E.adventurePanels = E.adventurePanels || [];
  E.adventurePanels.push({ id: 'solo', title: '🔮 Solo play (oracle & world)', render(ctx, game) {
    const s = (ctx.systems || {}).solo || {};
    const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const like = E.solo.likeLabels(s.oracle).map(([k, l]) => `<option value="${k}"${k === 'possible' ? ' selected' : ''}>${l}</option>`).join('');
    return `<div class="inline-group"><input id="soloQ" placeholder="Ask a yes/no question…" style="flex:1"><select id="soloL" aria-label="Likelihood">${like}</select>
      <button class="primary" onclick="run({type:'askOracle',question:document.getElementById('soloQ').value||'?',likelihood:document.getElementById('soloL').value})">Ask</button></div>
      <div class="inline-group" style="margin-top:6px">
        <button onclick="run({type:'soloKeywords',count:2})">🗝️ Keywords</button>
        <button onclick="run({type:'soloEvent'})">⚡ Event</button>
        <button onclick="run({type:'soloNpc'})">🧑 NPC</button>
        <button onclick="run({type:'soloQuest'})">📜 Quest</button>
        <button onclick="run({type:'soloExplore',area:'room'})">🔦 Explore</button>
        <button onclick="run({type:'soloEncounter',difficulty:'random'})">⚔️ Encounter</button>
        <button onclick="run({type:'soloNextArea'})" title="Dungeon Oracle: next random area, boss last">🗺️ Next area</button>
        <button onclick="run({type:'soloSettings',patch:{dungeonOracle:${!s.dungeonOracle}}})">${s.dungeonOracle ? '✅' : '⬜'} Dungeon Oracle</button>
      </div>
      ${(s.openThreads || []).length ? `<div class="muted" style="margin-top:6px">Threads: ${s.openThreads.map(esc).join(' · ')}</div>` : ''}
      ${(s.recent || []).length ? `<div class="muted" style="margin-top:6px">${s.recent.slice(-3).map(esc).join('<br>')}</div>` : ''}
      ${(() => { let j = []; try { j = (JSON.parse(localStorage.getItem('soloDndSolo') || 'null') || {}).journal || []; } catch (e) { /* none */ } return j.length ? `<div class="muted" style="margin-top:6px">From the sheet's DM drawer: ${j.slice(-3).map(e => esc(`${e.title}: ${String(e.text || '').split('\n')[0].slice(0, 120)}`)).join('<br>')}</div>` : ''; })()}
      <div class="muted" style="margin-top:4px">Full DM tools: the 🎲 DM drawer on the character sheet (press D).</div>`;
  } });
})(typeof window !== 'undefined' ? window : globalThis);
