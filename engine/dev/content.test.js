// Run from the SoloPlay folder: node engine/dev/content.test.js
// Tests engine/content.js: one pack format for feats, subclasses, classes, species, spells and magic items.
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(dir, '..', 'js', 'data.js'), 'utf8'), { filename: 'data.js' });   // the sheet's tables (CLASSES, SPECIES...)
['rng.js', 'rules.js', 'monsters.js', 'spells.js', 'core.js', 'features.js', 'content.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine, F = E.features, C = E.content;
const SHEET = n => vm.runInThisContext(n);   // js/data.js consts
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };
const errs = r => r.problems.filter(p => p.level === 'error').map(p => `${p.type}/${p.entry}: ${p.message}`);

const homebrew = {
  id: 'test-homebrew', name: 'Test Homebrew', version: 1,
  classes: {
    'Spellblade': { hitDie: 10, saves: ['str', 'int'], caster: { type: 'half', ability: 'int' }, skillChoices: { count: 2, options: ['arcana', 'athletics', 'history'] },
      features: [
        { name: 'Arcane Edge', level: 1, uses: 'pb', recharge: 'long', act: 'bonus', text: 'Bonus Action: your weapon glows; +1 to hit this turn.', toggle: { endsOn: 'turn', fx: [{ type: 'toHit', target: 'melee', value: 1 }] } },
        { name: 'Extra Attack', level: 5, text: 'Attack twice.', fx: [{ type: 'attacks', value: 2 }] }
      ] }
  },
  subclasses: {
    'Path of the Storm Blade': { cls: 'Spellblade', features: [{ name: 'Storm Skin', level: 3, text: 'Resistance to Lightning.', fx: [{ type: 'resist', value: ['lightning'] }] }] },
    'Oath of the Hearth': { cls: 'Paladin', features: [{ name: 'Hearthward', level: 3, text: '+1 AC in armor.', fx: [{ type: 'ac', value: 1, when: 'armor' }] }] }
  },
  species: {
    'Stoneborn': { speed: 25, size: 'Medium', senses: 'Darkvision 60ft', traits: [
      { name: 'Stone Hide', text: '+1 AC. Applied automatically.', fx: [{ type: 'ac', value: 1 }] },
      { name: 'Earth Step', uses: 'pb', recharge: 'long', act: 'bonus', text: 'Bonus Action: move through earth 10 ft.' }] }
  },
  feats: {
    'Storm Touched': { cat: 'general', level: 4, asi: { options: ['int', 'wis', 'cha'], amount: 1, max: 20 }, text: '+1 INT, WIS or CHA. Resistance to Thunder.', fx: [{ type: 'resist', value: ['thunder'] }] }
  },
  spells: {
    'Static Lash': { level: 0, school: 'Evocation', classes: ['Spellblade', 'Wizard'], castTime: 'action', range: '15 feet', attack: 'melee', damage: [{ dice: '1d10', type: 'lightning' }], text: 'Melee spell attack: 1d10 Lightning.' }
  },
  items: {
    'cloak-of-test': { name: 'Cloak of Testing', type: 'wondrous', rarity: 'uncommon', attune: true, mods: { acBonus: 1, saveBonus: 1 }, text: '+1 to AC and saving throws while attuned.' },
    'blade-of-sparks': { name: 'Blade of Sparks', type: 'weapon', rarity: 'rare', attune: true, bonus: 1, weapon: { base: 'Longsword', extraDamage: [{ dice: '1d6', type: 'lightning' }] }, text: '+1 longsword; +1d6 Lightning on a hit.' }
  }
};

t('a full homebrew pack loads into every table', () => {
  const r = C.register(homebrew);
  eq(errs(r), []);
  eq(r.counts, { classes: 1, subclasses: 2, species: 1, feats: 1, spells: 1, items: 2 });
  // features engine
  ok(F.CLASSES.Spellblade.length === 2 && F.SUBCLASSES['Path of the Storm Blade'].cls === 'Spellblade', 'features data');
  const p = F.derive({ className: 'Spellblade', subClass: 'Path of the Storm Blade', race: 'Stoneborn', level: 5, stats: { str: 16 }, ac: 15, feats: ['Storm Touched'] });
  eq([p.attacks, p.resist.sort(), p.ac], [2, ['lightning', 'thunder'], 16]);
  // sheet tables (js/data.js)
  const CL = SHEET('CLASSES'), SP = SHEET('SPECIES');
  ok(CL.Spellblade && CL.Spellblade.hitDie === 10 && CL.Spellblade.caster.type === 'half' && CL.Spellblade.subclasses.includes('Path of the Storm Blade'), 'sheet class');
  ok(CL.Paladin.subclasses.includes('Oath of the Hearth'), 'subclass added to an SRD class');
  ok(SP.Stoneborn && SP.Stoneborn.speed === '25ft' && SP.Stoneborn.trackers.some(x => x.name === 'Earth Step'), 'sheet species');
  // spells and items
  ok(E.SPELLS['static-lash'] && E.SPELLS['static-lash'].classes.includes('Wizard') && E.SPELLS['static-lash'].pack === 'Test Homebrew', 'spell');
  ok(E.ITEMS['cloak-of-test'].mods.acBonus === 1, 'item');
  ok(C.packs().some(x => x.id === 'test-homebrew' && x.problems === 0), 'listed');
});
t('engine: a homebrew class plays in the engine', () => {
  const g = E.createGame({ seed: 'hb' });
  g.dispatch({ type: 'addCharacter', character: { name: 'Vel', level: 5, className: 'Spellblade', subClass: 'Path of the Storm Blade', race: 'Stoneborn', stats: { str: 16 }, ac: 15, hp: 40, maxHp: 40, weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing' }] } });
  const c = g.getCreature('pc-1');
  ok(c.attacksPerAction === 2, 'Extra Attack from pack data: ' + c.attacksPerAction);
  ok((c.resist || []).includes('lightning'), 'resistance from the subclass');
});
t('broken entries are skipped and reported; the rest loads', () => {
  const r = C.register({ id: 'broken-pack', name: 'Broken', feats: {
    'Good Feat': { cat: 'origin', text: 'Fine.' },
    'No Text': { cat: 'origin' },
    'Bad Cat': { cat: 'heroic', text: 'x' },
    'Bad Uses': { cat: 'origin', text: 'x', uses: 'lots', recharge: 'long' },
    'Bad Fx': { cat: 'origin', text: 'x', fx: [{ type: 'resist', value: 'fire' }] },
    'Alert': { cat: 'origin', text: 'Replacing an SRD feat.' },
    'Odd Hook': { cat: 'origin', text: 'x', hook: 'notARealHook' }
  }, spells: { 'No Classes': { level: 1, text: 'x' } }, items: { 'x': { name: 'X', type: 'gizmo', text: 'x', mods: { flying: true } } }, gadgets: {} });
  const e = errs(r).join('\n');
  ['No Text', 'Bad Cat', 'Bad Uses', 'Bad Fx', 'Alert', 'No Classes'].forEach(n => ok(e.includes(`/${n}:`), `${n} reported:\n${e}`));
  ok(/item.*type must be/.test(e) && /unknown mod "flying"/.test(e), 'item errors');
  ok(r.problems.some(p => p.level === 'warning' && /notARealHook/.test(p.message)), 'unknown hook is a warning');
  ok(r.problems.some(p => p.level === 'warning' && /gadgets/.test(p.message)), 'unknown section warned');
  ok(F.FEATS['Good Feat'] && F.FEATS['Odd Hook'] && !F.FEATS['Bad Cat'] && !F.FEATS['No Text'], 'good ones loaded, bad ones not');
  eq(F.FEATS.Alert.pack, undefined, 'SRD Alert untouched');
  ok(C.problems('broken-pack').length >= 8, 'problems kept per pack');
});
t('a pack without an id or name is refused', () => {
  const r = C.register({ feats: { 'X': { cat: 'origin', text: 'x' } } });
  ok(errs(r).some(m => /id must be/.test(m)) && !F.FEATS.X, 'refused');
});
t('loading a pack again replaces its old entries; unregister takes them out', () => {
  C.register({ id: 'test-homebrew', name: 'Test Homebrew', feats: { 'Storm Touched 2': { cat: 'origin', text: 'v2' } } });
  ok(!F.FEATS['Storm Touched'] && F.FEATS['Storm Touched 2'], 'old feat gone, new one in');
  ok(!F.CLASSES.Spellblade && !SHEET('CLASSES').Spellblade && !SHEET('CLASSES').Paladin.subclasses.includes('Oath of the Hearth'), 'class and subclass gone');
  ok(!E.SPELLS['static-lash'] && !E.ITEMS['cloak-of-test'] && !F.SPECIES.Stoneborn && !SHEET('SPECIES').Stoneborn, 'spell, item, species gone');
  C.unregister('test-homebrew');
  ok(!F.FEATS['Storm Touched 2'] && !C.packs().some(p => p.id === 'test-homebrew'), 'unregistered');
});
t('validate() checks without loading; JSON import reports bad JSON', () => {
  const v = C.validate({ id: 'v', name: 'V', subclasses: { 'Orphan': { cls: 'Nope', features: [] } } });
  ok(v.some(p => /class "Nope" isn't loaded/.test(p.message)) && !F.SUBCLASSES.Orphan, 'validated only');
  ok(C.importJSON('{ not json').problems[0].message.startsWith('Not valid JSON'), 'bad JSON');
  const r = C.importJSON(JSON.stringify({ id: 'json-pack', name: 'JSON Pack', feats: { 'Json Feat': { cat: 'origin', text: 'From JSON.' } } }));
  ok(!errs(r).length && F.FEATS['Json Feat'], 'JSON pack loaded');
  C.removeImported('json-pack'); ok(!F.FEATS['Json Feat'], 'removed');
});

t('every SRD feat, class, subclass, species and spell passes the same checks', () => {
  const CL = SHEET('CLASSES'), pack = { id: 'srd-copy', name: 'SRD copy', feats: {}, classes: {}, subclasses: {}, species: {}, spells: {} };
  Object.entries(F.FEATS).filter(([, d]) => !d.pack).forEach(([n, d]) => { pack.feats[n + ' X'] = d; });
  Object.entries(F.CLASSES).filter(([n]) => CL[n]).forEach(([n, fs]) => { pack.classes[n + ' X'] = Object.assign({}, CL[n], { features: fs }); });
  Object.entries(F.SUBCLASSES).forEach(([n, s]) => { pack.subclasses[n + ' X'] = { cls: s.cls, features: s.features }; });
  Object.entries(F.SPECIES).forEach(([n, tr]) => { pack.species[n + ' X'] = { speed: 30, traits: tr }; });
  Object.values(E.SPELLS).forEach(s => { pack.spells[s.name + ' X'] = s; });
  const v = C.validate(pack);
  eq(v.map(p => `${p.entry}: ${p.message}`), []);
});

// ---------- Magic items (modules/srd/items.js) ----------
vm.runInThisContext(fs.readFileSync(path.join(dir, '..', 'modules', 'srd', 'items.js'), 'utf8'), { filename: 'srd/items.js' });
const hero = (o = {}) => Object.assign({ name: 'Ari', level: 5, className: 'Fighter', stats: { str: 16, dex: 14, con: 14 }, ac: 16, armor: 'heavy', hp: 44, maxHp: 44, inventory: [], weapons: [] }, o);
t('SRD items pack loads with no problems', () => { eq(C.problems('srd-items'), []); ok(E.ITEMS['cloak-of-protection'] && E.ITEMS['frost-brand'], 'items'); });
t('items: attunement, AC and save bonuses, +N armor and shields by name', () => {
  const cloak = { id: 1, name: 'Cloak of Protection', qty: 1 };
  let p = F.derive(hero({ inventory: [cloak] }));
  eq([p.ac, p.saveBonus('wis')], [16, 0], 'not attuned: nothing');
  cloak.attuned = true; p = F.derive(hero({ inventory: [cloak] }));
  eq([p.ac, p.saveBonus('wis'), p.attuned], [17, 1, 1], 'attuned');
  ok(p.list.some(e => e.source === 'item' && e.name === 'Cloak of Protection'), 'listed as an item feature');
  eq(F.derive(hero({ inventory: [{ name: '+1 Chain Mail', qty: 1, worn: true }] })).ac, 17, '+1 Chain Mail');
  eq(F.derive(hero({ inventory: [{ name: '+2 Shield', qty: 1 }], shield: true, ac: 18 })).ac, 20, '+2 Shield in hand');
  eq(F.derive(hero({ inventory: [{ name: '+2 Shield', qty: 1 }], shield: false })).ac, 16, 'shield not in hand');
  eq(F.derive(hero({ inventory: [{ name: 'Bracers of Defense', qty: 1, attuned: true }], armor: 'none', ac: 12 })).ac, 14, 'bracers unarmored');
  eq(F.derive(hero({ inventory: [{ name: 'Bracers of Defense', qty: 1, attuned: true }] })).ac, 16, 'bracers in armor: nothing');
  ok(F.derive(hero({ inventory: [{ name: 'Brooch of Shielding', qty: 1, attuned: true }] })).resist.includes('force'), 'resistance');
  eq(F.derive(hero({ inventory: [{ name: 'Cloak of Protection', qty: 0, attuned: true }] })).ac, 16, 'used up / given away');
});
t('items: magic weapons (+N by name, pack weapons with extra damage, attunement)', () => {
  const p = F.derive(hero());
  const plain = F.weaponProfile(p, { name: 'Longsword', ability: 'str' }), plus = F.weaponProfile(p, { name: '+2 Longsword', ability: 'str' });
  eq([plus.toHit - plain.toHit, plus.dmgBonus - plain.dmgBonus], [2, 2], '+2 Longsword');
  const gs = F.weaponProfile(p, { name: 'Giant Slayer Longsword', ability: 'str' });
  eq([gs.toHit - plain.toHit, gs.extraDamage.length], [1, 1], 'Giant Slayer +1 and extra damage');
  const FR = F.rules, h = { p, st: { turn: {} }, roll: e => ({ total: 7, text: e }), effect: () => {}, isOn: () => false, res: () => null, spend: () => false, log: () => {} };
  ok(FR.onHit(h, { target: { id: 'g', type: 'Giant' }, wp: gs }).some(x => /Giant Slayer/.test(x.text) && x.type === 'slashing'), 'vs a giant');
  ok(!FR.onHit(h, { target: { id: 'o', type: 'Humanoid' }, wp: gs }).some(x => /Giant Slayer/.test(x.text)), 'not vs others');
  const fb = { name: 'Frost Brand Greatsword', ability: 'str' };
  ok(!F.weaponProfile(p, fb).extraDamage.length, 'not attuned: no extra damage');
  const p2 = F.derive(hero({ inventory: [{ name: 'Frost Brand', qty: 1, attuned: true }] }));
  ok(F.weaponProfile(p2, fb).extraDamage.some(x => x.type === 'cold') && p2.resist.includes('fire'), 'attuned: cold damage and fire resistance');
});
t('items: an engine character gets item AC, saves and weapon bonuses', () => {
  const g = E.createGame({ seed: 'items' });
  g.dispatch({ type: 'addCharacter', character: hero({ inventory: [{ name: 'Ring of Protection', qty: 1, attuned: true }], weapons: [{ name: '+1 Greatsword', ability: 'str', dmgDice: '2d6', dmgType: 'Slashing' }] }) });
  const c = g.getCreature('pc-1');
  eq(E.rules.acOf ? E.rules.acOf(c) : c.ac, 17, 'AC 16 + ring');
  const atk = (c.attacks || []).find(a => /Greatsword/.test(a.name));
  ok(atk && atk.toHit === 3 + 3 + 1, 'to hit with +1: ' + JSON.stringify(atk && atk.toHit));
});

// The private DMG 2024 items pack, when it's in modules/private (it isn't shared)
const DMGP = path.join(dir, '..', 'modules', 'private', 'dmg', 'pack.js');
if (fs.existsSync(DMGP)) t('dmg pack: loads clean, skips SRD items, and its items apply', () => {
  const before = Object.keys(E.ITEMS).length;
  vm.runInThisContext(fs.readFileSync(DMGP, 'utf8'), { filename: 'dmg/pack.js' });
  const pk = E.content.packs().find(x => x.id === 'dmg-2024');
  ok(pk && pk.counts.items > 300, 'items loaded: ' + JSON.stringify(pk && pk.counts));
  eq(E.content.problems('dmg-2024').length, 0, 'no problems: ' + JSON.stringify(E.content.problems('dmg-2024').slice(0, 3)));
  ok(Object.keys(E.ITEMS).length === before + pk.counts.items, 'nothing replaced');
  ok(!Object.values(E.ITEMS).some(x => x.pack === pk.name && /^Ring of Protection$/i.test(x.name)), 'SRD Ring of Protection left to the SRD pack');
  const p = F.derive(hero({ armor: 'heavy', inventory: [{ name: 'Efreeti Chain', attuned: true }, { name: 'Ring of Resistance (Cold)', attuned: true }, { name: 'Rod of the Pact Keeper +2', attuned: true }, { name: 'Periapt of Proof against Poison', attuned: true }] }));
  eq(p.ac, 16 + 3, 'Efreeti Chain +3 AC');
  ok(p.immune.includes('fire') && p.immune.includes('poison') && p.resist.includes('cold'), 'immunities and resistance: ' + JSON.stringify([p.immune, p.resist]));
  ok(p.condImmune.includes('poisoned'), 'Poisoned immunity');
  eq(p.spellDC, 2, 'Rod of the Pact Keeper +2 spell DC');
  // Items that set a score: only while attuned, and only when higher
  const g = a => F.derive(hero({ stats: { str: 15, dex: 14, con: 14 }, inventory: [{ name: 'Gauntlets of Ogre Power', attuned: a }, { name: 'Belt of Giant Strength (Hill)', attuned: false }] }));
  eq(g(true).scores.str, 19, 'Gauntlets of Ogre Power: STR 19'); eq(g(true).mods.str, 4, 'STR mod +4');
  eq(g(false).scores.str, 15, 'not attuned: own STR');
  eq(F.derive(hero({ stats: { str: 20 }, inventory: [{ name: 'Gauntlets of Ogre Power', attuned: true }] })).scores.str, 20, 'a higher own score stays');
  eq(F.derive(hero({ stats: { str: 15 }, inventory: [{ name: 'Gauntlets of Ogre Power', attuned: true }, { name: 'Belt of Giant Strength (Fire)', attuned: true }] })).scores.str, 25, 'the highest item wins');
  const sb = F.weaponProfile(F.derive(hero({ inventory: [{ name: 'Sun Blade', attuned: true }] })), { name: 'Sun Blade', ability: 'str', dmgDice: '1d8', dmgType: 'Radiant' });
  ok(sb.magic === 2 && sb.extraDamage.some(x => x.dice === '1d8' && x.vs.includes('undead')), 'Sun Blade +2 and +1d8 vs Undead: ' + JSON.stringify([sb.magic, sb.extraDamage]));
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
