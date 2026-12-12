// Summoned creatures: familiars, steeds, spirits, undead (js/summons.js). Run: node tests/summons.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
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
  await ev(() => {
    TT.learn = (name, lvl) => { const id = newId(); S.spells.push({ id, name, level: lvl ? String(lvl) : 'C', prepared: true }); return id; };
    TT.slots = () => { for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = 4; S.spellSlots[l].used = 0; } };
    TT.pickBtn = re => { const b = [...document.querySelectorAll('#modalContent [data-c]')].find(x => re.test(x.textContent)); if (b) b.click(); return !!b; };
    TT.ctx = (slot, atk, dc, mod) => ({ slot, owner: TT.cora, atk, dc, mod: mod || 3 });
  });

  // ---------- the spells' stat blocks ----------
  let r = await ev(() => { const B = Summons.block, F = s => WildShape.formOf(s);
    const st2 = B('summon:steed:2:celestial:5:13'), st4 = F('summon:steed:4:fey:6:14'), dr = F('summon:dragon:5:cold:7:15'), dr6 = B('summon:dragon:6:cold:7:15'), sp = F('summon:insect:4:spider:6:14'), wa = F('summon:insect:4:wasp:6:14'), ob = F('summon:object:large:5:7:3'), ob7 = F('summon:object:medium:7:7:3');
    return { st2: [st2.ac, st2.hp, st2.actions[0].damage[0].dice, st2.actions[0].damage[0].type, st2.actions[0].toHit, st2.speed.fly], st4: [st4.ac, st4.speed.fly], dr: [dr.ac, dr.multi, dr.attacks[0].reach, dr.attacks[0].damage[0].dice, dr6.hp], sp: [sp.ac, sp.multi, sp.attacks.map(a => a.name).join()], wa: [wa.speed.fly, wa.attacks.length], ob: [ob.ac, ob.attacks[0].damage[0].dice, B('summon:object:large:5:7:3').hp], ob7: ob7.attacks[0].damage[0].dice, none: B('owl') }; });
  ok(r.st2.join() === '12,25,1d8+2,radiant,5,0' && r.st4.join() === '14,60', 'Otherworldly Steed: AC 10 + level, 5 + 10 per level HP, Slam 1d8 + level, Fly 60 at level 4', r);
  ok(r.dr.join() === '19,2,10,1d6+9,60' && r.sp.join() === '15,2,Poison Jab,Web Bolt' && r.wa.join() === '40,1', 'Draconic Spirit and Giant Insect at their levels', r);
  ok(r.ob.join() === '15,2d6+6,20' && r.ob7 === '3d4+3' && r.none === null, 'Animated Objects: Slam by size, +1d4 a level above 5', r);

  // ---------- Find Familiar through the spell ----------
  r = await ev(async () => { switchMember(TT.cora, true); TT.slots(); Gear.gain(100000); $('spellAbility').value = 'wis'; const id = TT.learn('Find Familiar', 1); const m = TT.mark(); castSpell(id); await settled(); const picked = TT.pickBtn(/^Owl/); await settled();
    const f = P.members.find(x => x.summon); return { picked, n: P.members.length, slot: S.spellSlots[1].used, name: f && f.data.name, ctl: f && f.control, w: f && f.data.weapons.length, owner: f && f.summon.owner === TT.cora, kind: f && f.summon.kind, log: TT.log(m), size: f && Summons.sizeOf(f.id), party: partySize() }; });
  ok(r.picked && r.n === 3 && r.slot === 1 && r.name === 'Owl (familiar)' && r.ctl === 'auto' && r.owner, 'casting Find Familiar: choose a CR 0 Beast, it joins the party played by the computer', r);
  ok(r.w === 0 && /can't attack/.test(r.log) && r.size === 1 && r.party === 2, "a familiar can't attack; a Tiny creature takes one square; it takes no place in the party of four", r);
  r = await ev(async () => { const id = S.spells.find(s => s.name === 'Find Familiar').id; castSpell(id); await settled(); TT.pickBtn(/^Cat/); await settled(); return P.members.filter(x => x.summon).map(x => x.data.name); });
  ok(r.length === 1 && r[0] === 'Cat (familiar)', 'casting it again changes the form: one familiar at a time', r);
  r = await ev(() => { const f = P.members.find(x => x.summon); switchMember(f.id, true); const out = { ac: FX.ac(), hp: +$('charHP').value, speed: $('charSpeed').value, chip: Summons.chipHTML(f.id), leave: FX.extraActions().some(x => /Leave Beast/.test(x.name)), dismiss: FX.extraActions().some(x => x.id === 'fx:Dismiss summon') }; switchMember(TT.cora, true); out.own = FX.extraActions().some(x => /^Dismiss Cat/.test(x.name)); return out; });
  ok(r.ac === 12 && r.hp >= 1 && /climb/.test(r.speed) && /Find Familiar/.test(r.chip) && !r.leave && r.dismiss && r.own, "its sheet is the stat block (AC, HP, Speed); Dismiss buttons for it and its caster, no 'Leave Beast form'", r);

  // ---------- Find Steed: attack, initiative, 0 HP ----------
  r = await ev(() => { Summons.summon('Find Steed', { type: 'fey' }, TT.ctx(2, 5, 13)); const s = P.members.find(x => x.summon && x.summon.kind === 'steed'); switchMember(s.id, true); const w = S.weapons[0]; const out = { name: s.data.name, toHit: FX.toHit(w), prev: FX.attackPreview ? FX.attackPreview(w).dmg : '', size: Summons.sizeOf(s.id), mapSize: BattleMap._.sizeOf(s.id), ex: FX.extraActions().some(x => x.name === 'Fey Step') }; switchMember(TT.cora, true); return out; });
  ok(r.name === 'Otherworldly Steed (Fey)' && r.toHit === 5 && /1d8\+2 psychic/i.test(r.prev) && r.size === 2 && r.mapSize === 2, "Find Steed: the Slam uses the caster's spell attack; a Large token on the map", r);
  ok(r.ex, "its Bonus Action (Fey Step) is a button", r.ex);
  r = await ev(() => { const es = TT.fight(['Goblin Warrior'], 5, TT.cora); const o = S.combat.order; const ci = o.findIndex(x => x.id === TT.cora), st = P.members.find(x => x.summon && x.summon.kind === 'steed'), fam = P.members.find(x => x.summon && x.summon.kind === 'familiar'); const si = o.findIndex(x => x.id === st.id), fi = o.findIndex(x => x.id === fam.id); return { right: si === ci + 1, same: o[si].init === o[ci].init, fam: fi >= 0, n: o.length }; });
  ok(r.right && r.same && r.fam, 'in a fight the steed takes its turn right after its caster; the familiar has its own Initiative', r);
  r = await ev(async () => { const st = P.members.find(x => x.summon && x.summon.kind === 'steed'); const e = S.enemies[0]; const i = (e.attacks || []).findIndex(a => /scimitar/i.test(a.name)); const m = TT.mark(); TT.rig(0.9); enemyAttack(e.id, i, st.id); TT.rig(null); const l = TT.log(m); const hp = memberHP(st).hp; return { l, hp, max: memberHP(st).max }; });
  ok(/Otherworldly Steed/.test(r.l) && /takes \d+ damage/.test(r.l), 'a monster can attack the steed', r);
  r = await ev(async () => { const st = P.members.find(x => x.summon && x.summon.kind === 'steed'); S.combat.turn = S.combat.order.findIndex(x => x.id === st.id); switchMember(st.id, true); TT.fresh(); S.targetId = S.enemies[0].id; const m = TT.mark(); TT.rig(0.5); autoPCTurn(); TT.rig(null); clearTimeout(autoTimer); const l = TT.log(m); return l; });
  ok(/Otherworldly Slam/.test(r), 'on its turn the computer attacks with the Slam', r.slice(0, 300));
  r = await ev(async () => { const st = P.members.find(x => x.summon && x.summon.kind === 'steed'); switchMember(st.id, true); $('charHP').value = 0; hpChanged(true); await settled(); clearTimeout(autoTimer); return { gone: !P.members.some(x => x.id === st.id), active: P.activeId === TT.cora || S.combat.order[S.combat.turn].id !== TT.cora, order: S.combat.order.some(x => x.id === st.id), cur: !!S.combat.order[S.combat.turn] }; });
  ok(r.gone && r.active && !r.order && r.cur, 'at 0 Hit Points the steed disappears (on its own turn, the next one starts)', r);
  r = await ev(async () => { endCombat(); await settled(); return P.members.filter(x => x.summon).length; });
  ok(r === 1, 'the familiar stays after the fight', r);

  // ---------- Summon Dragon: Concentration ----------
  r = await ev(async () => { switchMember(TT.cora, true); TT.slots(); const id = TT.learn('Summon Dragon', 5); castSpell(id, { slot: 5 }); await settled(); TT.pickBtn(/^Cold/); await settled(); const d = P.members.find(x => x.summon && x.summon.spell === 'Summon Dragon');
    const res = (S.effects || []).find(e => e.name === 'Summon Dragon'); const inc = FX.incoming([{ amount: 10, type: 'cold' }], {}).total; const conc = S.concentration && S.concentration.spell;
    switchMember(d.id, true); const dInc = FX.incoming([{ amount: 10, type: 'fire' }], {}).total, multi = WildShape.multi(); switchMember(TT.cora, true);
    Spells.endConcentration('test'); await settled(); return { name: d.data.name, res: !!res, inc, conc, dInc, multi, gone: !P.members.some(x => x.summon && x.summon.spell === 'Summon Dragon'), resGone: !(S.effects || []).some(e => e.name === 'Summon Dragon') }; });
  ok(r.name === 'Draconic Spirit' && r.conc === 'Summon Dragon' && r.res && r.inc === 5, 'Summon Dragon: the spirit comes, and its caster resists the chosen type', r);
  ok(r.dInc === 5 && r.multi === 2, 'the spirit resists its five types and makes two Rend attacks at level 5', r);
  ok(r.gone && r.resGone, 'when the Concentration ends the spirit and the Resistance go', r);

  // ---------- Animate Dead, Animate Objects ----------
  r = await ev(() => { const a = Summons.undeadFor('Animate Dead', 3), b = Summons.undeadFor('Animate Dead', 5), c = Summons.undeadFor('Create Undead', 8), d = Summons.undeadFor('Create Undead', 9); const z = Summons.summon('Animate Dead', { slug: 'zombie', n: 3 }, TT.ctx(5, 7, 15)); return { a: a.skeleton, b: b.zombie, c: [c.ghoul, c.ghast, c.wight], d: [d.ghoul, d.mummy], z: z.map(m => m.data.name), own: z.every(m => m.summon.own) }; });
  ok(r.a === 1 && r.b === 5 && r.c.join() === '5,2,2' && r.d.join() === '6,2', 'how many undead a slot raises', r);
  ok(r.z.join() === 'Zombie 1,Zombie 2,Zombie 3' && r.own, 'Animate Dead: the zombies come, with their own Initiative', r);
  r = await ev(() => { P.members.filter(m => m.summon && m.summon.spell === 'Animate Dead').forEach(m => Summons.dismiss(m.id, 'test')); const o = Summons.summon('Animate Objects', { sizes: ['large', 'large'] }, TT.ctx(5, 7, 15, 3)); const names = o.map(m => m.data.name); o.forEach(m => Summons.dismiss(m.id, 'test')); return names; });
  ok(r.length === 1 && r[0] === 'Animated Object (Large)', 'Animate Objects: a Large object counts as two of the spellcasting modifier (3)', r);

  // ---------- party bookkeeping ----------
  r = await ev(() => { const f = P.members.find(x => x.summon); const e = TT.foe('Goblin Warrior'); e.hp = 0; e.xp = 100; const before = [XP.of(TT.bram), XP.of(TT.cora)]; XP.award(); return { b: XP.of(TT.bram) - before[0], c: XP.of(TT.cora) - before[1], fam: XP.of(f.id) }; });
  ok(r.b === 50 && r.c === 50 && r.fam === 0, 'XP is shared by the characters, not the familiar', r);
  r = await ev(() => { const f = P.members.find(x => x.summon); removeMember(f.id); return { gone: !P.members.some(x => x.summon), saved: (readSavedChars() || []).some(c => /familiar/.test(c.data.name || '')) }; });
  ok(r.gone && !r.saved, 'Remove in the party bar dismisses a summoned creature (it is not kept as a saved character)', r);
  r = await ev(async () => { Summons.summon('Find Steed', { type: 'celestial' }, TT.ctx(3, 5, 13)); saveNow(); return P.members.length; });
  await p.reload(); await settled(p);
  r = await ev(() => { const s = P.members.find(m => m.summon); if (!s) return null; switchMember(s.id, true); const out = { name: s.data.name, ac: FX.ac(), w: S.weapons.map(w => w.name).join() }; switchMember(P.members[0].id, true); return out; });
  ok(r && r.name === 'Otherworldly Steed (Celestial)' && r.ac === 13 && r.w === 'Otherworldly Slam', 'a summoned creature is kept with the party (reload)', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
