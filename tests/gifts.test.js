// Supernatural gifts: Blessings and Charms (js/gifts.js). Run: node tests/gifts.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.held = e => { const c = (e.conditions || {}).grappled; return c ? `${c.source}:${c.dc}` : ''; };
    TT.click = id => { const t = setInterval(() => { const b = $(id); if ($('modalOverlay').style.display === 'flex' && b) { clearInterval(t); b.click(); } }, 5); return t; };
  });

  const ids = await ev(() => [TT.bram, TT.cora]);
  let r = await ev(() => { const g = Object.values(SRDEngine.ITEMS).filter(x => x.type === 'gift'); return { n: g.length, b: g.filter(x => /Blessing/.test(x.rarity)).length, att: g.some(x => x.attune), names: Object.keys(Gifts.LIST).length }; });
  ok(r.n === 14 && r.b === 7 && !r.att && r.names === 14, 'the 7 Blessings and 7 Charms are magic items with no Attunement', r);
  r = await ev(() => { const s = Object.values(SRDEngine.ITEMS).filter(x => x.type === 'gift').map(x => x.rarity); const t = ['common', 'uncommon', 'rare', 'very rare', 'legendary']; return s.every(x => !t.includes(x.toLowerCase())); });
  ok(r, 'gifts never come up in treasure rolls (their rarity is "Supernatural gift")', r);

  // Protection: +1 AC and saves
  r = await ev(() => { switchMember(TT.bram, true); const ac0 = FX.ac(), sv0 = saveBonus('dex'); const m = TT.mark(); Gifts.grant('protection'); const out = { ac0, ac1: FX.ac(), sv0, sv1: saveBonus('dex'), inv: S.inventory.filter(i => i.gift === 'protection').length, log: TT.log(m) }; out.again = Gifts.grant('protection'); out.log2 = TT.log(m); return out; });
  ok(r.ac1 === r.ac0 + 1 && r.sv1 === r.sv0 + 1 && r.inv === 1, 'Blessing of Protection: +1 AC and +1 to saving throws', r);
  ok(r.again === false && /can't benefit from two of the same Blessing/.test(r.log2), 'the same Blessing twice is refused', r.log2);
  r = await ev(() => { const c = FX.acOf(TT.bram); switchMember(TT.cora, true); const o = FX.acOf(TT.bram); switchMember(TT.bram, true); return { c, o }; });
  ok(r.c === r.o, 'a companion\'s view of the blessed character has the same AC', r);
  r = await ev(() => { Gifts.remove('protection'); return { ac: FX.ac(), left: S.inventory.some(i => i.gift === 'protection'), st: !!Gifts.state().protection }; });
  ok(!r.left && !r.st, 'removing a gift takes it off the Inventory', r);

  // Health / Understanding: the score, its cap, taking it back
  r = await ev(() => { const m = TT.mark(); Gifts.grant('health'); const con = +$('statCon').value, sv = saveBonus('con'); Gifts.remove('health'); return { con, sv, back: +$('statCon').value, log: TT.log(m) }; });
  ok(r.con === 16 && r.back === 14 && /Constitution 14 → \*?\*?16/.test(r.log.replace(/\*/g, '**')), 'Blessing of Health: CON 14 → 16, back to 14 when it goes', r);
  r = await ev(() => { $('statWis').value = 21; refreshSheet(); Gifts.grant('understanding'); const a = +$('statWis').value; const g = Gifts.state().understanding.gain; Gifts.remove('understanding'); const b = +$('statWis').value; $('statWis').value = 10; refreshSheet(); return { a, g, b }; });
  ok(r.a === 22 && r.g === 1 && r.b === 21, 'Blessing of Understanding: WIS 21 → 22 (the cap), back to 21', r);
  r = await ev(() => { $('newItemName').value = 'Blessing of Health'; $('newItemQty').value = '1'; addItem(); const con = +$('statCon').value; const it = S.inventory.find(i => i.name === 'Blessing of Health'); const m = TT.mark(); removeItem(it.id); return { con, back: +$('statCon').value, log: TT.log(m), st: !!Gifts.state().health }; });
  ok(r.con === 16 && r.back === 14 && !r.st && /gone from Bram's Inventory/.test(r.log), 'typed into the Inventory it raises CON; deleted there it gives it back', r);
  r = await ev(() => { $('newItemName').value = 'Blessing of Health'; $('newItemQty').value = '2'; addItem(); const a = S.inventory.filter(i => i.name === 'Blessing of Health').map(i => i.qty); const con = +$('statCon').value; Gifts.remove('health'); return { a, con, back: +$('statCon').value }; });
  ok(JSON.stringify(r.a) === '[1]' && r.con === 16 && r.back === 14, 'two of the same typed in count once (one line, +2 once)', r);

  // Magic Resistance: a monster's spell save, not its other saves
  r = await ev(() => {
    Gifts.grant('magicRes');
    const out = { adv: advSources('save_vs_spell') };
    const es = TT.fight(['Cultist Fanatic'], 30); const e = es[0];
    const ab = Monsters.abilities(e).find(a => a.name === 'Hold Person');
    out.ab = ab && ab.name;
    if (ab) { e.uses = {}; let m = TT.mark(); TT.rig(0.01); Monsters.use(e.id, ab.name, [TT.bram]); TT.rig(null); out.log = TT.log(m); out.para = !!S.conditions.paralyzed;
      m = TT.mark(); TT.rig(0.99); Monsters.tick(TT.bram, 'end'); Monsters.tick(TT.bram, 'end'); TT.rig(null); out.rep = TT.log(m); out.free = !S.conditions.paralyzed; }
    endCombat();
    return out;
  });
  ok(r.adv.includes('Blessing of Magic Resistance'), 'Blessing of Magic Resistance gives Advantage on saves against spells', r.adv);
  ok(r.ab && /Blessing of Magic Resistance/.test(r.log) && r.para, `a monster's spell (${r.ab}): the save has Advantage`, r.log);
  ok(/again/.test(r.rep) && /Blessing of Magic Resistance/.test(r.rep) && r.free, 'the save repeated at the end of the turn has it too', r.rep);
  r = await ev(() => { const es = TT.fight(['Young Green Dragon'], 30); const e = es[0]; const ab = Monsters.abilities(e).find(a => !a.spell && a.spellKind !== 'attack' && a.abil); e.uses = {}; const m = TT.mark(); if (ab) Monsters.use(e.id, ab.name, [TT.bram]); const log = TT.log(m); endCombat(); return { ab: ab && ab.name, log }; });
  ok(r.ab && !/Magic Resistance/.test(r.log), `a breath that is no spell (${r.ab}): no Advantage from it`, r.log);
  r = await ev(() => { const c = { name: 'x', saveAdv: [] }; SRDEngine.features.applyToCreature(c, gatherCharData()); const t = { saveAdv: c.saveAdv }; const a = SRDEngine.rules && SRDEngine.rules.d20 ? null : null; return { sa: c.saveAdv }; });
  ok(r.sa.includes('spell'), 'the Encounter Table engine gets Advantage against spells too', r);
  await ev(() => Gifts.remove('magicRes'));

  // Weapon Enhancement and the Slayer
  r = await ev(() => {
    S.weapons = [{ id: 7001, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 7002, name: 'Flame Tongue Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }];
    const w = S.weapons[0], p0 = SRDEngine.features.weaponProfile(FX.profile(), w);
    Gifts.grant('weapon'); const ch = Gifts.choices('weapon').map(x => x.name);
    Gifts.bind('weapon', 7001); FX.invalidate(); const p1 = SRDEngine.features.weaponProfile(FX.profile(), w);
    const name = w.name; Gifts.remove('weapon');
    return { ch, name, h0: p0.toHit, h1: p1.toHit, d0: p0.dmgBonus, d1: p1.dmgBonus, back: w.name };
  });
  ok(JSON.stringify(r.ch) === '["Longsword"]', 'only a nonmagical weapon can take the Blessing of Weapon Enhancement', r.ch);
  ok(r.name === 'Longsword +1' && r.h1 === r.h0 + 1 && r.d1 === r.d0 + 1 && r.back === 'Longsword', 'Weapon Enhancement: Longsword +1 (+1 to hit and damage), a Longsword again when it goes', r);
  r = await ev(() => {
    const w = S.weapons[0]; Gifts.grant('slayer'); Gifts.bind('slayer', 7001, 'giant'); FX.invalidate();
    const p = SRDEngine.features.weaponProfile(FX.profile(), w), name = w.name;
    for (let i = 0; i < 8; i++) Gifts.day(true);
    const mid = { name: w.name, days: Gifts.state().slayer.days };
    const m = TT.mark(); Gifts.day(true);
    return { name, item: p.item, extra: p.extraDamage.map(x => x.dice).join(), mid, after: w.name, has: Gifts.has('slayer'), log: TT.log(m) };
  });
  ok(r.name === 'Giant Slayer Longsword' && r.item === 'Giant Slayer' && r.extra === '2d6', 'Charm of the Slayer: a Giant Slayer Longsword (+2d6 against Giants)', r);
  ok(r.mid.name === 'Giant Slayer Longsword' && r.mid.days === 1 && r.after === 'Longsword' && !r.has && /vanishes/.test(r.log), 'after 9 days the Charm vanishes and the weapon is normal again', r);

  // Wound Closure: death saves and Hit Point Dice
  r = await ev(() => {
    Gifts.grant('wound');
    $('charHP').value = 0; S.deathSaves = { successes: 0, failures: 0 }; TT.rig(0.1); const m = TT.mark(); rollDeathSave(); TT.rig(null);
    const ds = Object.assign({}, S.deathSaves); $('charHP').value = 60; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true);
    return { ds, log: TT.log(m) };
  });
  ok(r.ds.successes === 1 && r.ds.failures === 0 && /3 counts as 10/.test(r.log), 'Wound Closure: a death save of 3 counts as 10 (a success)', r);
  const shortRest = async () => ev(async () => {
    $('charHP').value = 20; S.hitDiceUsed = 0; hpChanged(true); TT.rig(0.5);
    const p = takeShortRest(); await settled(); $('srSpend').click(); await settled(); const line = $('srRolls').innerHTML; const hp = +$('charHP').value; $('srDone').click(); await p; TT.rig(null);
    $('charHP').value = 60; hpChanged(true); return { hp, line };
  });
  r = await shortRest();
  ok(r.hp === 36 && /doubled/.test(r.line), 'Wound Closure: a Hit Point Die (6 + 2) restores double, 16', r);
  await ev(() => Gifts.remove('wound'));
  r = await shortRest();
  ok(r.hp === 28, 'without it the same die restores 8', r);
  r = await ev(() => { S.inventory.push({ id: newId(), name: 'Periapt of Wound Closure', qty: 1, itemId: Object.values(SRDEngine.ITEMS).find(x => x.name === 'Periapt of Wound Closure').id }); const a = Gifts.woundClosure(); S.inventory[S.inventory.length - 1].attuned = true; const b = Gifts.woundClosure(); return { a, b }; });
  ok(r.a === '' && r.b === 'Periapt of Wound Closure', 'the Periapt of Wound Closure works while attuned', r);
  r = await shortRest();
  ok(r.hp === 36, 'the attuned Periapt doubles the Hit Point Die too', r);
  await ev(() => { S.inventory = S.inventory.filter(i => i.name !== 'Periapt of Wound Closure'); renderInventory(); });

  // Feather Falling: the map and a pit
  r = await ev(() => {
    const st = BattleMap.state(); const k = String(TT.bram);
    st.tokens[k] = Object.assign({ x: 2, y: 2 }, st.tokens[k] || {}, { z: 30 }); $('charHP').value = 60; hpChanged(true);
    const hp0 = +$('charHP').value; Terrain.fall(TT.bram, 'test'); const hit = hp0 - +$('charHP').value; setCondition('prone', false, null, null, true);
    Gifts.grant('feather'); st.tokens[k].z = 30; $('charHP').value = 60; hpChanged(true);
    const m = TT.mark(); Terrain.fall(TT.bram, 'test'); const out = { hit, hp: +$('charHP').value, z: st.tokens[k].z || 0, prone: !!S.conditions.prone, log: TT.log(m) };
    const m2 = TT.mark(); Traps.spring('pit', 1, [TT.bram]); out.pit = +$('charHP').value; out.plog = TT.log(m2);
    return out;
  });
  ok(r.hit > 0, 'a 30-foot fall hurts without Feather Falling', r.hit);
  ok(r.hp === 60 && r.z === 0 && !r.prone && /Charm of Feather Falling/.test(r.log), 'Charm of Feather Falling: no damage, not Prone, on the ground', r);
  ok(r.pit === 60 && /drifts down into the pit/.test(r.plog), 'and a pit trap deals no falling damage', r.plog);
  r = await ev(() => { $('charHP').value = 60; hpChanged(true); TT.rig(0.5); const m = TT.mark(); Traps.spring('spiked', 0, [TT.bram]); TT.rig(null); const hp = +$('charHP').value; $('charHP').value = 60; hpChanged(true); return { hp, log: TT.log(m) }; });
  ok(r.hp === 50 && /spikes still hurt/.test(r.log), 'a Spiked Pit\'s spikes still hurt (2d8 = 10), the fall does not', r);

  // Heroism, Vitality, Valhalla
  r = await ev(() => {
    $('charTempHP').value = 0; Gifts.grant('heroism'); const m = TT.mark(); const a = Gifts.use('heroism');
    const eff = (S.effects || []).find(e => /Heroism/.test(e.name));
    return { a, temp: +$('charTempHP').value, eff: eff && eff.mods, rounds: eff && eff.rounds, gone: !Gifts.has('heroism'), log: TT.log(m) };
  });
  ok(r.a && r.temp === 10 && r.eff && r.eff.attackBonusDice === '1d4' && r.rounds === 600 && r.gone, 'Charm of Heroism: 10 Temporary HP and Bless for an hour, then it vanishes', r);
  r = await ev(() => {
    S.exhaustion = 3; setCondition('poisoned', true, 'test'); Gifts.grant('vitality');
    const a = Gifts.use('vitality'); return { a, ex: S.exhaustion, pois: !!S.conditions.poisoned, vit: S.fx.vitality, gone: !Gifts.has('vitality') };
  });
  ok(r.a && r.ex === 0 && !r.pois && r.vit && r.gone, 'Charm of Vitality: Exhaustion and Poisoned gone', r);
  r = await shortRest();
  ok(r.hp === 32 && /Vitality/.test(r.line), 'and a Hit Point Die restores its maximum (10 + 2)', r);
  r = await ev(() => { Gifts.day(true); return !S.fx.vitality; });
  ok(r, 'the Vitality day ends when a day passes', r);
  r = await ev(() => {
    Gifts.grant('valhalla'); const m = TT.mark(); const a = Gifts.use('valhalla'); const b = Gifts.use('valhalla');
    const log = TT.log(m); for (let i = 0; i < 6; i++) Gifts.day(true); const c6 = Gifts.state().valhalla.cool; Gifts.day(true);
    return { a, b, log, c6, c7: Gifts.state().valhalla.cool, ex: FX.extraActions().some(x => x.id === 'fx:Gift valhalla') };
  });
  ok(r.a && r.b === false && /Berserker/.test(r.log) && /again for 7 more days/.test(r.log), 'Blessing of Valhalla: 2 Berserkers, then not for 7 days', r.log);
  ok(r.c6 === 1 && r.c7 === 0 && r.ex, 'after 7 days it can be used again', r);
  r = await ev(() => { TT.fight(['Goblin Warrior'], 60); const a = Gifts.use('valhalla'); const t = Battle.turn().action; const b = Gifts.state().valhalla.cool; Gifts.state().valhalla.cool = 0; const m = TT.mark(); const c = Gifts.use('valhalla'); const log = TT.log(m); endCombat(); return { a, t, b, c, log }; });
  ok(r.a && r.t === true && r.b === 7 && r.c === false && /no action left/.test(r.log), 'in a fight it is a Magic action: the action is spent, no second one', r);

  // Charms that cast spells
  r = await ev(() => {
    Gifts.grant('darkvision'); const sl = JSON.stringify(S.spellSlots[2]); const m = TT.mark(); const a = Gifts.cast('darkvision', 'Darkvision');
    return { a, left: Gifts.state().darkvision.left, sl, sl2: JSON.stringify(S.spellSlots[2]), temp: S.spells.some(s => s.charm !== undefined), log: TT.log(m) };
  });
  ok(r.a && r.left === 2 && r.sl === r.sl2 && !r.temp && /casts Darkvision \(from the Charm of Darkvision/.test(r.log) && /save DC 11/.test(r.log), 'Charm of Darkvision: cast with no slot, DC 8 + 3 + 0 for a non-caster, 2 charges left', r);
  r = await ev(() => { Gifts.cast('darkvision', 'Darkvision'); const m = TT.mark(); Gifts.cast('darkvision', 'Darkvision'); return { has: Gifts.has('darkvision'), log: TT.log(m) }; });
  ok(!r.has && /the Charm vanishes/.test(r.log), 'after three castings the Charm vanishes', r);
  r = await ev(async () => {
    // with a party the spell asks for its target first, as any ally spell does
    const pick = async name => { await settled(); const all = [...document.querySelectorAll('#modalContent input[type=checkbox]')]; all.forEach(x => { if (x.checked) x.click(); }); const box = all.find(x => (x.closest('label') || x.parentNode).textContent.includes(name)); if (box && !box.checked) box.click(); const btns = [...document.querySelectorAll('#modalContent button')]; btns[btns.length - 1].click(); await settled(); };
    switchMember(TT.cora, true); Gifts.grant('restoration'); setCondition('poisoned', true, 'test');
    const a = Gifts.cast('restoration', 'Lesser Restoration'); await pick('Cora'); const p1 = !!S.conditions.poisoned, l1 = Gifts.state().restoration.left;
    const m = TT.mark(); const b = Gifts.cast('restoration', 'Greater Restoration'); await pick('Cora'); const has = Gifts.has('restoration'); const log = TT.log(m);
    const c = Gifts.cast('restoration', 'Lesser Restoration');
    const dc = spellDC(), slots = S.spellSlots[2].used + S.spellSlots[5].used, temp = S.spells.some(x => x.charm !== undefined); switchMember(TT.bram, true); return { a, p1, l1, b, has, c, log, dc, slots, temp };
  });
  ok(r.a && !r.p1 && r.l1 === 2 && r.slots === 0, 'Charm of Restoration: Lesser Restoration (1 charge, no slot) ends Poisoned', r);
  ok(r.b && !r.has && r.c === false && new RegExp(`save DC ${r.dc}`).test(r.log) && !r.temp, 'Greater Restoration takes the last 2 charges, with the caster\'s own DC; then it is gone', r);

  // Days for the party, travel, the window, saves
  r = await ev(() => {
    Gifts.remove('feather'); Gifts.grant('feather'); switchMember(TT.cora, true); Gifts.grant('feather'); switchMember(TT.bram, true);
    const d0 = Gifts.state().feather.days; Gifts.partyDay(); const b = Gifts.state().feather.days; switchMember(TT.cora, true); const c = Gifts.state().feather.days; switchMember(TT.bram, true);
    Travel.endDay(); const b2 = Gifts.state().feather.days;
    return { d0, b, c, b2 };
  });
  ok(r.b === r.d0 - 1 && r.c === 9 && r.b2 === r.b - 1, 'a day passes for the whole party, and at Day\'s end in Travel', r);
  r = await ev(async () => { saveNow(); const raw = localStorage.getItem('soloDndParty') || ''; switchMember(TT.cora, true); switchMember(TT.bram, true); return { kept: Gifts.state().feather && Gifts.state().feather.days, inv: S.inventory.some(i => i.gift === 'feather') }; });
  ok(r.kept === 8 && r.inv, 'gifts and their days are kept with the character', r);
  r = await ev(async () => {
    Gifts.grant('weapon'); Gifts.open(); await settled();
    const n = document.querySelectorAll('#modalContent [data-gf]').length, opts = $('gfGrant') ? $('gfGrant').options.length : 0, sel = !!$('gfW_weapon');
    document.querySelector('#modalContent [data-gf="bind:weapon"]').click(); await settled();
    return { n, opts, sel, name: S.weapons[0].name, closed: $('modalOverlay').style.display !== 'flex', ex: FX.extraActions().some(x => x.id === 'fx:Gifts') };
  });
  ok(r.sel && r.opts === 11 && r.name === 'Longsword +1' && r.closed, 'the 🎁 window: the gifts held, a weapon to choose, the other 11 to grant', r);
  ok(r.ex, 'the 🎁 Gifts button is among the character\'s buttons', r.ex);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
