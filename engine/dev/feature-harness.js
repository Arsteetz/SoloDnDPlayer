// Shared helpers for the per-feature test files: engine/dev/classes.test.js (the 12 classes and the SRD subclasses)
// and a content pack's own classes test (modules/private/phb/classes.test.js).
//
//   node engine/dev/classes.test.js            one line per failure, then a summary
//   node engine/dev/classes.test.js --list     every feature with its result
//   node engine/dev/classes.test.js --json     the results as JSON (used to build a coverage table)
//   SOLOPLAY_ROOT=<folder> node ...            test another copy of the app (an older backup) with today's tests
//
// One test per class feature: feat(owner, level, name, fn). Every test first checks that the feature is listed
// on the sheet from its level and not before; fn then checks the rule itself. text(...) is for features that
// are reference text only (nothing for the app to roll or track): it checks the level and the wording.
const path = require('path'), fs = require('fs'), vm = require('vm');

module.exports = function harness(opts = {}) {
  const root = opts.root || process.env.SOLOPLAY_ROOT || path.join(__dirname, '..', '..');
  const E0 = () => globalThis.SRDEngine;
  const load = f => vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
  if (!globalThis.SRDEngine || !globalThis.SRDEngine.features) ['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', 'features.js'].filter(f => fs.existsSync(path.join(root, 'engine', f))).forEach(f => load('engine/' + f));
  if (!E0().SPELLS && fs.existsSync(path.join(root, 'engine/spells.js'))) load('engine/spells.js');
  const E = globalThis.SRDEngine, F = E.features, FR = F.rules;
  if (!E.content && fs.existsSync(path.join(root, 'engine/content.js'))) load('engine/content.js');
  (opts.packs || []).forEach(f => { if (fs.existsSync(path.join(root, f))) load(f); });

  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
  const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };
  const STATS = { str: 16, dex: 14, con: 14, int: 12, wis: 14, cha: 16 };
  const sheet = (o = {}) => Object.assign({ name: 'Hero', level: 1, stats: Object.assign({}, STATS), saves: {}, skills: {}, ac: 10, hp: 30, maxHp: 30, hitDice: 'd10', weapons: [], trackers: [] }, o);
  // A profile: P('Rogue', 5, 'Thief', { stats: {...}, choices: {...}, on: ['Rage'] })
  const P = (cls, level, sub, o = {}) => {
    const d = sheet(Object.assign({ className: cls, level, subClass: sub || '' }, o));
    if (o.stats) d.stats = Object.assign({}, STATS, o.stats);
    if (o.on) d.fxOn = o.on;
    return F.derive(d);
  };
  const W = (p, name, o = {}) => F.weaponProfile(p, Object.assign({ name, isProf: true }, o));
  const part = (parts, re) => (parts || []).find(x => re.test(x.text || ''));

  // A stand-in host for the pure rules: fixed dice (every die shows o.die, default 3), and it records what happens.
  function host(p, o = {}) {
    const store = {}; p.list.forEach(e => { if (e.def.uses !== undefined) store[e.name] = { max: F.scale(e.def.uses, p.ctx), used: 0 }; });
    Object.entries(o.res || {}).forEach(([n, v]) => { store[n] = typeof v === 'number' ? { max: v, used: 0 } : v; });
    const rec = { logs: [], conds: [], dmgs: [], effects: [], heals: [], temps: [], moves: [], pushes: [], strikes: [], healsT: [], tempsT: [], gained: [], spent: [] };
    let d20s = (o.d20s || []).slice();
    const on = {}; (o.on || [...(p.on || [])]).forEach(n => { on[n] = true; });
    const h = Object.assign(rec, {
      id: 'pc-1', p, st: Object.assign({ on, turn: {} }, o.st || {}), auto: !!o.auto, armor: p.armor, self: { id: 'pc-1', name: 'Hero', hp: o.hp ?? 20, maxHp: o.maxHp ?? 30 },
      res: n => store[n] || null, spend: (n, k = 1) => { const r = store[n]; if (!r || r.max - r.used < k) return false; r.used += k; return true; },
      restore: (n, k) => { if (store[n]) store[n].used = Math.max(0, store[n].used - k); },
      isOn: n => !!h.st.on[n], setOn: (n, v) => { if (v) h.st.on[n] = true; else delete h.st.on[n]; },
      roll: (e, x = {}) => {
        const m = String(e).match(/^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/); if (!m) return { total: parseInt(e) || 0, text: String(e) };
        const n = (+m[1]) * (x.crit ? 2 : 1);
        if (o.rolls && o.rolls.length) { const xs = o.rolls.shift(); return { total: xs.reduce((a, v) => a + v, 0) + (+(m[3] || 0)), text: `${n}d${m[2]}[${xs.join(',')}]` }; }
        return { total: n * (o.die || 3) + (+(m[3] || 0)), text: `${n}d${m[2]}` };
      },
      d20: () => d20s.length ? d20s.shift() : 10, log: s => rec.logs.push(s), hp: () => o.hp ?? 20, maxHp: () => o.maxHp ?? 30,
      heal: n => rec.heals.push(n), tempHp: n => rec.temps.push(n),
      allies: () => o.allies || 0, save: (t, abil, dc, why) => { rec.saves = (rec.saves || []).concat([[abil, dc, why]]); return !!o.targetSaves; }, selfSave: () => !!o.selfSaves,
      cond: (t, n, v) => rec.conds.push([n, v !== false]), dmg: (t, a, ty, why) => rec.dmgs.push([a, ty, why]),
      effect: (t, name, mods, turns) => rec.effects.push({ name, mods, turns }), hasCond: n => !!(o.conds || []).includes(n),
      reactionFree: () => o.reaction !== false, useReaction: () => { o.reaction = false; rec.reactionUsed = true; }, bonusFree: () => o.bonus !== false, useBonus: () => { o.bonus = false; rec.bonusUsed = true; },
      other: () => o.other || null, retaliate: t => { rec.retaliated = t; }, cleave: () => {}, hasItem: re => !!(o.items || []).some(n => re.test(n)),
      smiteSlot: () => o.slots === 0 ? 0 : 1, slotsLeft: () => o.slots ?? 3, spendPactSlot: () => o.pact || 0, recoverSlots: (n, maxLvl) => { rec.recovered = [n, maxLvl]; return o.recover || [1]; },
      foes: () => o.foes || [], inCombat: () => o.inCombat !== false, friends: () => o.friends || [], healT: (t, n) => rec.healsT.push([t.id, n]), tempHpT: (t, n) => rec.tempsT.push([t.id, n]),
      spendSlot: () => { if ((o.slots ?? 3) < 1) return 0; o.slots = (o.slots ?? 3) - 1; rec.spent.push(1); return 1; }, gainSlot: l => { rec.gained.push(l); return true; },
      strike: x => rec.strikes.push(x), move: (kind, ft, why) => rec.moves.push([kind, ft, why]), push: (t, ft) => rec.pushes.push(ft),
      store
    });
    if (o.askReroll !== undefined) h.askReroll = () => !!o.askReroll;
    return h;
  }
  const foe = (o = {}) => Object.assign({ id: 'foe-1', name: 'Ogre', hp: 40, maxHp: 59, size: 'Large', type: 'giant', conditions: {} }, o);

  // The engine: a game with characters and monsters, optionally in combat on the first character's turn.
  const pc = (cls, level, sub, o = {}) => { const d = sheet(Object.assign({ className: cls, level, subClass: sub || '', hp: 60, maxHp: 60, ac: 14 }, o)); if (o.stats) d.stats = Object.assign({}, STATS, o.stats); return d; };
  function game(chars, o = {}) {
    const g = E.createGame({ seed: o.seed || 'feat' });
    [].concat(chars).forEach((c, i) => g.dispatch({ type: 'addCharacter', character: Object.assign({ name: 'Hero' + (i + 1) }, c), control: (o.auto ? 'auto' : undefined) }));
    [].concat(o.monsters || []).forEach(m => g.dispatch(typeof m === 'string' ? { type: 'spawn', monster: m } : Object.assign({ type: 'spawn' }, m)));
    if (o.combat) { g.dispatch({ type: 'startCombat' }); let n = 0; while (g.current() && g.current().id !== 'pc-1' && n++ < 50) g.dispatch({ type: 'nextTurn' }); }
    g.use = (feature, x = {}) => g.dispatch(Object.assign({ type: 'useFeature', actor: 'pc-1', feature }, x));
    g.me = () => g.getCreature('pc-1');
    g.patch = (o, id = 'pc-1') => g.dispatch({ type: 'updateCreature', id, patch: o });
    // set how many uses of a resource are spent
    g.used = (name, n, id = 'pc-1') => { const r = JSON.parse(JSON.stringify(g.getCreature(id).resources)); r[name].used = n; return g.patch({ resources: r }, id); };
    g.left = n => { const r = g.me().resources[n]; return r ? r.max - r.used : null; };
    g.texts = r => (r.events || []).map(e => e.text || '').join(' | ');
    return g;
  }
  // Try seeds until `fn(game)` returns true (for things that need a hit, a failed save...). Fails after n tries.
  const within = (n, build, fn, m) => { for (let s = 0; s < n; s++) { if (fn(build('s' + s))) return; } throw new Error(m || `not seen in ${n} tries`); };

  // The sheet's own class table (hit dice, saves, caster type, spell slots, subclass lists): js/data.js is data only.
  let sheetData = null;
  const data = () => {
    if (sheetData) return sheetData;
    const src = fs.readFileSync(path.join(root, 'js/data.js'), 'utf8') + '\n;({ CLASSES, FULL_CASTER_SLOTS, PACT_SLOTS, SKILLS })';
    sheetData = vm.runInNewContext(src, { Object, Array, JSON, Math }, { filename: 'js/data.js' });
    const m = fs.readFileSync(path.join(root, 'js/character.js'), 'utf8').match(/function asiLevels\(\) \{[\s\S]*?\n\}/);
    sheetData.asiLevels = cls => m ? vm.runInNewContext(`(${m[0].replace('function asiLevels()', 'function ()')})()`, { $: () => ({ value: cls }) }) : null;
    return sheetData;
  };
  const slotsFor = (cls, level) => { const D = data(), c = D.CLASSES[cls].caster; if (!c) return null; if (c.type === 'pact') return { pact: D.PACT_SLOTS[level - 1] }; return (c.type === 'half' ? D.FULL_CASTER_SLOTS[Math.ceil(level / 2) - 1] : D.FULL_CASTER_SLOTS[level - 1]).slice(); };

  // ---- recording ----
  const results = [];
  const defsOf = owner => F.CLASSES[owner] || (F.SUBCLASSES[owner] && F.SUBCLASSES[owner].features) || null;
  const clsOf = owner => F.CLASSES[owner] ? owner : (F.SUBCLASSES[owner] || {}).cls;
  const subOf = owner => F.CLASSES[owner] ? '' : owner;
  function listed(owner, level, name) {
    const defs = defsOf(owner); ok(defs, `${owner} isn't defined`);
    const def = defs.find(f => f.name === name && f.level === level); ok(def, `${owner} has no "${name}" at level ${level}`);
    ok(def.text && def.text.length > 10, `${name} has no rule text`);
    const at = L => F.derive(sheet({ className: clsOf(owner), subClass: subOf(owner), level: L })).list.filter(e => e.name === name).length;
    ok(at(level) >= 1, `${name} isn't on a level ${level} sheet`);
    if (level > 1) ok(at(level - 1) < at(level), `${name} is already on a level ${level - 1} sheet`);
    return def;
  }
  function record(owner, level, name, kind, fn) {
    const r = { owner, cls: clsOf(owner) || owner, level, name, kind, ok: true, existed: !!(defsOf(owner) || []).find(f => f.name === name && f.level === level) };
    try { fn(); } catch (e) { r.ok = false; r.error = String(e.message || e).split('\n')[0]; r.stack = (e.stack || '').split('\n').slice(0, 4).join('\n   '); }
    results.push(r);
  }
  // A feature the app applies or tracks.
  const feat = (owner, level, name, fn) => record(owner, level, name, 'rule', () => { const def = listed(owner, level, name); fn(def); });
  // A feature that is reference text on the sheet (nothing to roll or track).
  const text = (owner, level, name, re) => record(owner, level, name, 'text', () => { const def = listed(owner, level, name); ok(re.test(def.text), `${name}: the text doesn't say ${re}`); });
  // A rule the sheet itself carries (spell slots, Ability Score Improvements...): not a row in the feature table.
  const rule = (owner, level, name, fn) => { record(owner, level, name, 'rule', fn); results[results.length - 1].existed = true; results[results.length - 1].sheet = true; };
  // Every feature in the table of each owner must have a test.
  function complete(owners) {
    owners.forEach(owner => (defsOf(owner) || []).forEach(f => {
      if (!results.some(r => r.owner === owner && r.level === f.level && r.name === f.name)) results.push({ owner, cls: clsOf(owner), level: f.level, name: f.name, kind: 'rule', ok: false, existed: true, error: 'no test for this feature' });
    }));
  }
  function finish() {
    const bad = results.filter(r => !r.ok);
    if (process.argv.includes('--json')) { console.log(JSON.stringify(results.map(r => { const x = Object.assign({}, r); delete x.stack; return x; }))); return; }
    if (process.argv.includes('--list')) results.forEach(r => console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.owner} ${r.level}: ${r.name}${r.kind === 'text' ? ' (text)' : ''}`));
    bad.forEach(r => console.log(`FAIL ${r.owner} ${r.level}: ${r.name}\n   ${r.stack || r.error}`));
    console.log(`${results.length - bad.length} passed, ${bad.length} failed (${results.length} class features)`);
    if (bad.length) process.exit(1);
  }
  return { root, E, F, FR, eq, ok, sheet, P, W, part, host, foe, pc, game, within, data, slotsFor, feat, text, rule, complete, finish, results, listed };
};
