// Base-game rules, batch 2 (SRD 5.2.1): Metamagic (js/metamagic.js), Rituals (js/spellcast.js), Long Rest limits (js/longrest.js).
// Run: node tests/metamagic.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, more) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '14', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18 }, saves: {}, spellAbility: 'cha', weapons: [], trackers: [] }, more || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Sela', 'Sorcerer', 10)); await sync();
    addAlly(); applyCharData(TT.hero('Bram', 'Fighter', 10, { hitDice: 'd10', spellAbility: '', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } }), { keepShared: true }); await sync(); saveNow();
    [TT.sela, TT.bram] = P.members.map(m => m.id); switchMember(TT.sela, true);
    S.choices.Metamagic = ['Careful Spell', 'Distant Spell', 'Empowered Spell', 'Extended Spell', 'Heightened Spell', 'Quickened Spell', 'Seeking Spell', 'Subtle Spell', 'Transmuted Spell', 'Twinned Spell'];
    const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: 900 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    S.spells = []; TT.sp = {}; ['Fire Bolt', 'Charm Person', 'Hold Person', 'Burning Hands', 'Detect Magic', 'Alarm', 'Shield of Faith', 'Bless', 'Shocking Grasp'].forEach(n => { TT.sp[n] = add(n); });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = foes => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); switchMember(TT.sela, true);
      const es = foes.map(f => TT.foe(f)); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 20; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.sela); k++) { nextTurn(); clearTimeout(autoTimer); }
      if (P.activeId !== TT.sela) switchMember(TT.sela, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, slotSpell: false, apotheosis: false }); };
    TT.sp0 = () => { const t = findTracker('Font of Magic'); t.used = 0; for (let i = 1; i <= 9; i++) if (S.spellSlots[i]) S.spellSlots[i].used = 0; };
    TT.pts = () => { const t = findTracker('Font of Magic'); return t.max - t.used; };
  });

  // ---------- the bar, Quickened, Twinned ----------
  let r = await ev(async () => {
    const out = {}; TT.sp0(); const es = TT.fight(['Goblin Warrior', 'Goblin Warrior']);
    out.bar = Battle.items ? null : null;
    out.mm = Metamagic.bar().map(x => `${x.name}|${x.sub}|${x.cost}`);
    out.pool = TT.pts();
    Metamagic.toggle('Quickened Spell'); out.armed = Metamagic.on('Quickened Spell');
    TT.rig(0.6); let m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.q = TT.log(m0);
    const t = Battle.turn(); out.qt = [t.action, t.bonus, t.slotSpell]; out.qpts = TT.pts(); out.after = Metamagic.on('Quickened Spell');
    // no level 1+ spell after a Quickened one this turn
    m0 = TT.mark(); castSpell(TT.sp['Charm Person']); out.after1 = TT.log(m0);
    // Quickened on a Bonus Action spell: refused, nothing spent
    TT.fresh(); Metamagic.toggle('Quickened Spell'); m0 = TT.mark(); out.bad = castSpell(TT.sp['Shield of Faith'], { targets: [TT.sela] }); out.badLog = TT.log(m0); out.badPts = TT.pts();
    Metamagic.toggle('Quickened Spell');
    // Twinned: Charm Person on both goblins at level 1
    TT.fresh(); Metamagic.toggle('Twinned Spell'); TT.rig(0.01); m0 = TT.mark(); castSpell(TT.sp['Charm Person'], { targets: es.map(e => e.id) }); out.tw = TT.log(m0);
    out.twc = es.map(e => !!(e.conditions || {}).charmed); out.twSlots = S.spellSlots[1].used; out.twPts = TT.pts();
    // Twinned refused on Fire Bolt (a cantrip)
    TT.fresh(); Metamagic.toggle('Twinned Spell'); m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.twBad = TT.log(m0); Metamagic.clear();
    TT.rig(null); endCombat(); return out;
  });
  ok(r.mm.length === 10 && r.mm.includes('Quickened|2 SP|free') && r.pool === 10, 'the ten options are bar buttons with their cost', r.mm);
  ok(r.armed && /casts Fire Bolt/.test(r.q) && /Metamagic\*?\*?: Quickened Spell \(2 Sorcery Points, 8 left\)/.test(r.q.replace(/\*/g, '')) && r.qt[0] === false && r.qt[1] === true && r.qpts === 8 && !r.after, 'Quickened: Fire Bolt as a Bonus Action, 2 points spent, disarmed', [r.q, r.qt, r.qpts]);
  ok(/Charm Person/.test(r.after1) && /one per turn|already cast a spell with a slot/i.test(r.after1), 'no level 1+ spell after a Quickened spell this turn', r.after1);
  ok(r.bad === false && /can't use Quickened Spell on Shield of Faith/.test(r.badLog) && r.badPts === 8, 'an option that does not fit is refused and nothing is spent', r.badLog);
  ok(r.twc[0] && r.twc[1] && r.twSlots === 1 && r.twPts === 7, 'Twinned: Charm Person charms two foes with one level 1 slot and 1 point', [r.tw, r.twc, r.twSlots, r.twPts]);
  ok(/can't use Twinned Spell on Fire Bolt/.test(r.twBad), 'Twinned is refused on a cantrip', r.twBad);

  // ---------- Heightened, Transmuted, Empowered, Seeking, Subtle, Distant, Extended ----------
  r = await ev(async () => {
    const out = {}; TT.sp0(); const es = TT.fight(['Goblin Warrior']); const e = es[0];
    Metamagic.toggle('Heightened Spell'); TT.rig(0.6); let m0 = TT.mark(); castSpell(TT.sp['Hold Person'], { targets: [e.id] }); out.h = TT.log(m0); S.concentration && Spells.endConcentration('test');
    TT.fresh(); Metamagic.toggle('Transmuted Spell'); await wait(10); out.modal = $('modalContent').textContent; Metamagic.setType('Cold');
    TT.rig(0.6); m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.t = TT.log(m0);
    TT.fresh(); Metamagic.toggle('Empowered Spell'); TT.rig(0.01); m0 = TT.mark(); e.ac = 1; castSpell(TT.sp['Burning Hands'], { targets: [e.id] }); out.emp = TT.log(m0); e.ac = 15;
    TT.fresh(); Metamagic.toggle('Seeking Spell'); let k = 0; const seq = [0.01, 0.99]; Math.random = () => seq[Math.min(k++, 1)]; const p0 = TT.pts(); m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.seek = TT.log(m0); out.seekPts = p0 - TT.pts();
    TT.fresh(); Metamagic.toggle('Seeking Spell'); TT.rig(0.99); const p1 = TT.pts(); castSpell(TT.sp['Fire Bolt']); out.seekHit = p1 - TT.pts();
    // Subtle: works in Silence
    TT.fresh(); S.effects.push({ name: 'Silence', mods: { silenced: true } });
    m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.sil = TT.log(m0);
    TT.fresh(); Metamagic.toggle('Subtle Spell'); TT.rig(0.6); m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.sub = TT.log(m0); S.effects = S.effects.filter(x => x.name !== 'Silence');
    // Distant: Shocking Grasp (Touch) reaches 30 ft
    out.reach = [Range.spellReach(S.spells.find(s => s.name === 'Shocking Grasp'))]; Metamagic.toggle('Distant Spell'); out.reach.push(Range.spellReach(S.spells.find(s => s.name === 'Shocking Grasp')), Range.spellReach(S.spells.find(s => s.name === 'Fire Bolt'))); Metamagic.clear();
    // Extended: Bless (Concentration, 1 minute) lasts 20 rounds, Advantage on its Concentration save
    TT.fresh(); Metamagic.toggle('Extended Spell'); castSpell(TT.sp['Bless'], { targets: [TT.sela] }); out.ext = [S.concentration && S.concentration.spell, S.concentration && S.concentration.rounds, S.concentration && S.concentration.extended];
    TT.rig(0.6); m0 = TT.mark(); damagePlayer(4, 'test'); out.extSave = TT.log(m0);
    TT.rig(null); endCombat(); return out;
  });
  ok(/Disadvantage: Heightened Spell/.test(r.h) && /Heightened Spell \(2 Sorcery Points/.test(r.h), 'Heightened: the target saves with Disadvantage', r.h);
  ok(/Cold/.test(r.modal) && /Cold/.test(r.t) && !/Fire\b(?! Bolt)/.test(r.t.replace(/Fire Bolt/g, '')), 'Transmuted: Fire Bolt deals Cold damage', r.t);
  ok(/Empowered: /.test(r.emp) && /Empowered Spell \(1 Sorcery Point/.test(r.emp), 'Empowered: low damage dice are rerolled', r.emp);
  ok(/Seeking Spell: the miss/.test(r.seek) && r.seekPts === 1 && r.seekHit === 0, 'Seeking: a miss is rerolled for 1 point; a hit costs nothing', [r.seek, r.seekPts, r.seekHit]);
  ok(/Verbal component|silence/i.test(r.sil) && !/casts Fire Bolt/.test(r.sil) && /casts Fire Bolt/.test(r.sub) && /Subtle Spell/.test(r.sub), 'Subtle: a spell can be cast in Silence', [r.sil, r.sub]);
  ok(r.reach[0] === 5 && r.reach[1] === 30 && r.reach[2] === 240, 'Distant: Touch becomes 30 ft, 120 ft becomes 240 ft', r.reach);
  ok(r.ext[0] === 'Bless' && r.ext[1] === 20 && r.ext[2] === true && /Advantage: [^\n]*Extended Spell/.test(r.extSave), 'Extended: twice the duration, Advantage on its Concentration save', [r.ext, r.extSave]);

  // ---------- Careful ----------
  r = await ev(async () => {
    const out = {}; TT.sp0(); const es = TT.fight(['Goblin Warrior']);
    const bram = P.members.find(m => m.id === TT.bram), hp0 = parseInt(bram.data.hp);
    Metamagic.toggle('Careful Spell'); TT.rig(0.6); const m0 = TT.mark(); castSpell(TT.sp['Burning Hands'], { targets: [es[0].id, TT.bram] }); out.c = TT.log(m0);
    out.hp = [hp0, parseInt(P.members.find(m => m.id === TT.bram).data.hp)];
    TT.rig(null); endCombat(); return out;
  });
  ok(/spared by Careful Spell/.test(r.c) && r.hp[0] === r.hp[1], 'Careful: an ally in the area takes nothing', r);

  // ---------- Rituals ----------
  r = await ev(async () => {
    const out = {}; TT.sp0(); if (S.combat.active) endCombat(); switchMember(TT.sela, true);
    renderSpells(); out.btn = [...document.querySelectorAll('#spellList .spell-row')].filter(x => /Ritual/.test(x.textContent)).map(x => x.querySelector('strong').textContent.split(' (')[0]);
    let m0 = TT.mark(); out.ok = castSpell(TT.sp['Detect Magic'], { ritual: true }); out.log = TT.log(m0); out.slots = S.spellSlots[1].used;
    S.concentration && Spells.endConcentration('test');
    m0 = TT.mark(); out.no = castSpell(TT.sp['Charm Person'], { ritual: true }); out.noLog = TT.log(m0);
    TT.fight(['Goblin Warrior']); m0 = TT.mark(); out.fight = castSpell(TT.sp['Detect Magic'], { ritual: true }); out.fightLog = TT.log(m0); endCombat();
    return out;
  });
  ok(r.btn.includes('Detect Magic') && r.btn.includes('Alarm') && !r.btn.includes('Charm Person'), 'the Spells page offers 🕯️ Ritual for Ritual spells only', r.btn);
  ok(r.ok === true && /as a Ritual/.test(r.log) && r.slots === 0, 'a Ritual spends no slot', [r.log, r.slots]);
  ok(r.no === false && /no Ritual tag/.test(r.noLog) && r.fight === false && /too long in a fight/.test(r.fightLog), 'not without the Ritual tag, not in a fight', [r.noLog, r.fightLog]);

  // ---------- Long Rest ----------
  r = await ev(async () => {
    const out = {}; switchMember(TT.sela, true); S.spellSlots[1].used = 2; $('charHP').value = 0; hpChanged(true);
    let m0 = TT.mark(); out.zero = takeLongRest(); out.zeroLog = TT.log(m0); out.slots = S.spellSlots[1].used;
    $('charHP').value = 5; hpChanged(true); m0 = TT.mark(); takeLongRest(); out.rest = TT.log(m0); out.slots2 = S.spellSlots[1].used;
    m0 = TT.mark(); takeLongRest(); out.again = TT.log(m0);
    $('charHP').value = 0; hpChanged(true); S.deathSaves = { successes: 3, failures: 0 }; m0 = TT.mark(); out.stable = takeLongRest(); out.stableLog = TT.log(m0); out.stableHp = $('charHP').value;
    $('charHP').value = 0; hpChanged(true); S.deathSaves = { successes: 0, failures: 3 }; m0 = TT.mark(); out.dead = takeLongRest(); out.deadHp = $('charHP').value; out.deadLog = TT.log(m0);
    S.deathSaves = { successes: 0, failures: 0 }; $('charHP').value = 60; hpChanged(true);
    return out;
  });
  ok(r.zero === false && /at 0 Hit Points/.test(r.zeroLog) && r.slots === 2, 'no Long Rest at 0 Hit Points: nothing comes back', r);
  ok(r.slots2 === 0 && !/second Long Rest/.test(r.rest) && /second Long Rest on day/.test(r.again), 'with 1 HP it works; a second one on the same day is noted', [r.rest, r.again]);
  ok(r.stable !== false && /Stable and regains 1 Hit Point/.test(r.stableLog) && +r.stableHp > 1 && r.dead === false && r.deadHp === '0' && /dead/.test(r.deadLog), 'a Stable character gets 1 HP back first and rests; the dead stay dead', [r.stableLog, r.stableHp, r.deadLog]);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(`${n - fails}/${n} passed`); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('TEST CRASHED', e); process.exit(1); });
