// The Ready action (js/ready.js). Run: node tests/ready.test.js
//   1. a readied attack      2. lapse, drop, Reaction and reach      3. a readied spell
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
    TT.sword = () => ({ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    TT.spells = names => { let id = 9000; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 2 : 0; S.spellSlots[l].used = 0; } };
    TT.used = () => [1, 2, 3].map(l => S.spellSlots[l].used).join();
    TT.to = (id, show) => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (show && P.activeId !== show) switchMember(show, true); };
    TT.pickReady = async name => { Battle.standard('ready'); await settled(); const b = [...document.querySelectorAll('#modalContent button[data-i]')].find(x => x.querySelector('strong').textContent === name); if (!b) { const all = [...document.querySelectorAll('#modalContent button[data-i]')].map(x => x.querySelector('strong').textContent).join('|'); if ($('modalOverlay').style.display === 'flex') closeModal(); return 'missing: ' + all; } $('rdTrigger').value = 'the ogre steps up'; b.click(); await settled(); return 'ok'; };
  });

  // ---------- 1: a readied attack ----------
  let r = await ev(async () => {
    const out = {}; const [ogre] = TT.fight(['Ogre'], 5); ogre.hp = 300; S.weapons = [TT.sword()];
    Battle.standard('ready'); await settled(); out.modal = [$('modalOverlay').style.display, [...document.querySelectorAll('#modalContent button[data-i] strong')].map(x => x.textContent).join('|'), Battle.turn().action]; closeModal();
    TT.fresh(); let m0 = TT.mark(); out.pick = await TT.pickReady('Attack: Longsword'); out.set = [TT.log(m0), JSON.stringify(Ready.state()), Battle.turn().action];
    out.ex = FX.extraActions().filter(x => /Trigger|Drop/.test(x.name)).map(x => `${x.name}:${x.cost}`).join(' ; '); await settled(); out.chip = /⏳ Ready: attack with Longsword/.test($('battle').textContent);
    // on the ogre's turn the trigger comes
    P.autoMonsters = false; TT.to(ogre.id, TT.bram); TT.rig(0.7); m0 = TT.mark(); const hp0 = ogre.hp; Battle.extra('fx:Ready trigger'); TT.rig(null);
    out.trig = [TT.log(m0), ogre.hp < hp0, Battle.turn().reaction, FX.reactionFree(), Ready.state()];
    m0 = TT.mark(); Battle.extra('fx:Ready trigger'); out.gone = [TT.log(m0), FX.extraActions().some(x => /Trigger/.test(x.name))];
    return out;
  });
  ok(r.modal[0] === 'flex' && /Attack: Longsword/.test(r.modal[1]) && /Something else/.test(r.modal[1]) && r.modal[2] === true, 'Ready spends the action and asks what to do on the trigger', r.modal);
  ok(r.pick === 'ok' && /readies: attack with Longsword, when the ogre steps up/.test(r.set[0]) && /"kind":"weapon"/.test(r.set[1]), 'the readied attack and its trigger are kept', r.set);
  ok(/Trigger: attack with Longsword:reaction ; Drop the readied action:free/.test(r.ex) && r.chip, 'Trigger and Drop buttons, and a chip on the card', [r.ex, r.chip]);
  ok(/The trigger comes \(the ogre steps up\): Bram attacks with the Reaction/.test(r.trig[0]) && /Longsword → Ogre/.test(r.trig[0]) && r.trig[1] && r.trig[2] === true && r.trig[3] === false && !r.trig[4], 'on the foe\'s turn the trigger rolls the attack and spends the Reaction', r.trig);
  ok(r.gone[0] === '' && !r.gone[1], 'it is used once', r.gone);

  // ---------- 2: it lapses, can be dropped, needs a Reaction and reach ----------
  r = await ev(async () => {
    const out = {}; const [ogre] = S.enemies; TT.to(TT.bram); TT.fresh(); await TT.pickReady('Attack: Longsword');
    TT.to(ogre.id, TT.bram); let m0 = TT.mark(); TT.to(TT.bram); out.lapse = [TT.log(m0), Ready.state()];
    TT.fresh(); await TT.pickReady('Attack: Longsword'); m0 = TT.mark(); Battle.extra('fx:Ready drop'); out.drop = [TT.log(m0), Ready.state()];
    TT.fresh(); await TT.pickReady('Attack: Longsword'); TT.to(ogre.id, TT.bram); ogre.dist = 40; m0 = TT.mark(); Battle.extra('fx:Ready trigger'); out.far = [TT.log(m0), !!Ready.state(), FX.reactionFree()];
    ogre.dist = 5; FX.useReaction(); m0 = TT.mark(); Battle.extra('fx:Ready trigger'); out.noRx = [TT.log(m0), !!Ready.state()];
    TT.to(TT.bram); TT.fresh(); out.other = await TT.pickReady('Something else'); TT.to(ogre.id, TT.bram); m0 = TT.mark(); Battle.extra('fx:Ready trigger'); out.oth = [TT.log(m0), FX.reactionFree(), Ready.state()];
    return out;
  });
  ok(/readied action \(attack with Longsword\) was not triggered/.test(r.lapse[0]) && !r.lapse[1], 'not triggered by the start of the next turn: it lapses', r.lapse);
  ok(/is dropped/.test(r.drop[0]) && !r.drop[1], 'it can be dropped', r.drop);
  ok(/can't be made: Ogre is out of reach/.test(r.far[0]) && r.far[1] && r.far[2], 'out of reach: no attack, the Reaction is kept', r.far);
  ok(/Reaction/.test(r.noRx[0]) && r.noRx[1], 'with the Reaction already used it can\'t be triggered', r.noRx);
  ok(r.other === 'ok' && /Bram acts with the Reaction/.test(r.oth[0]) && r.oth[1] === false && !r.oth[2], 'something else: the trigger notes it and spends the Reaction', r.oth);

  // ---------- 3: a readied spell ----------
  r = await ev(async () => {
    const out = {}; if (S.combat.active) endCombat(); switchMember(TT.cora, true); const [ogre] = TT.fight(['Ogre'], 30, TT.cora); ogre.hp = 300; TT.spells(['Guiding Bolt', 'Sacred Flame', 'Bless', 'Healing Word']);
    Battle.standard('ready'); await settled(); out.list = [...document.querySelectorAll('#modalContent button[data-i] strong')].map(x => x.textContent).join('|'); closeModal(); TT.fresh();
    S.concentration = null; castSpell(TT.ids['Bless'], { targets: [TT.cora] }); out.bless = S.concentration && S.concentration.spell; TT.fresh(); const u0 = TT.used();
    let m0 = TT.mark(); out.pick = await TT.pickReady('Spell: Guiding Bolt'); out.set = [TT.log(m0), TT.used(), u0, S.concentration && S.concentration.spell, (S.effects || []).some(e => e.name === 'Bless')];
    TT.to(ogre.id, TT.cora); TT.rig(0.7); m0 = TT.mark(); const hp0 = ogre.hp; Battle.extra('fx:Ready trigger'); await settled(); out.armed = [Battle.armed && Battle.armed.name, TT.used(), Ready.releasing === TT.ids['Guiding Bolt']];
    Battle.pick(ogre.id); await settled(); Battle.castPicked(); await settled(); TT.rig(null);
    out.cast = [TT.log(m0).slice(0, 400), ogre.hp < hp0, TT.used(), Battle.turn().reaction, Ready.state(), S.concentration, Ready.releasing];
    // Concentration breaks while the spell is held: it is lost with its slot
    TT.to(TT.cora); TT.fresh(); const u1 = TT.used(); await TT.pickReady('Spell: Guiding Bolt'); out.held = [TT.used(), S.concentration && S.concentration.ready]; Spells.endConcentration('test'); TT.to(ogre.id, TT.cora);
    m0 = TT.mark(); Battle.extra('fx:Ready trigger'); out.broke = [TT.log(m0), TT.used(), u1, Ready.state()];
    // released but never cast: at the next turn the slot is spent after all
    TT.to(TT.cora); TT.fresh(); const u2 = TT.used(); await TT.pickReady('Spell: Guiding Bolt'); TT.to(ogre.id, TT.cora); Battle.extra('fx:Ready trigger'); await settled(); out.mid = TT.used(); Battle.disarm(); m0 = TT.mark(); TT.to(TT.cora); out.never = [TT.log(m0).slice(0, 200), TT.used(), u2, Ready.state(), Ready.releasing];
    // a cantrip
    TT.fresh(); out.cantrip = await TT.pickReady('Spell: Sacred Flame'); out.cUsed = TT.used(); endCombat(); out.end = [Ready.state(), S.concentration];
    return out;
  });
  ok(/Spell: Guiding Bolt/.test(r.list) && /Spell: Sacred Flame/.test(r.list) && /Spell: Bless/.test(r.list) && !/Healing Word/.test(r.list), 'spells with a casting time of an action can be readied (not a Bonus Action spell)', r.list);
  ok(r.pick === 'ok' && r.bless === 'Bless' && r.set[1] === '2,0,0' && r.set[2] === '1,0,0' && r.set[3] === 'Guiding Bolt (held)' && r.set[4] === false, 'readying a spell spends its slot now and takes Concentration (Bless ends)', r.set);
  ok(r.armed[0] === 'Guiding Bolt' && r.armed[1] === '1,0,0' && r.armed[2], 'the trigger arms the spell for its target', r.armed);
  ok(/releases Guiding Bolt with the Reaction/.test(r.cast[0]) && /Guiding Bolt/.test(r.cast[0]) && r.cast[1] && r.cast[2] === '2,0,0' && r.cast[3] === true && !r.cast[4] && !r.cast[5] && !r.cast[6], 'released: it resolves, one slot in all, the Reaction is spent, Concentration is free again', r.cast);
  ok(r.held[1] === true && /is lost: Concentration on it broke/.test(r.broke[0]) && r.broke[1] === r.held[0] && !r.broke[3], 'if Concentration breaks, the held spell is lost with its slot', [r.held, r.broke]);
  ok(/was not triggered: the spell is lost/.test(r.never[0]) && r.never[1] !== r.never[2] && r.mid === r.never[2] && !r.never[3] && !r.never[4], 'a release that is never cast still costs the slot at the next turn', [r.mid, r.never]);
  ok(r.cantrip === 'ok' && r.cUsed === r.never[1] && !r.end[0] && !r.end[1], 'a cantrip spends no slot; the end of the fight clears what was readied', [r.cUsed, r.end]);

  // ---------- 4: a spell with its free cast left (Magic Initiate, a species spell): the free cast is used, not a slot ----------
  r = await ev(async () => {
    const out = {}; if (S.combat.active) endCombat(); switchMember(TT.cora, true); const [ogre] = TT.fight(['Ogre'], 30, TT.cora); ogre.hp = 300; TT.spells(['Guiding Bolt']);
    const gb = S.spells[0]; gb.notes = 'Fey gift: once per Long Rest without a slot'; const free = () => Spells.freeCast(gb);
    let m0 = TT.mark(); out.pick = await TT.pickReady('Spell: Guiding Bolt'); out.set = [TT.used(), free(), /Its free cast is spent/.test(TT.log(m0)), !!Ready.state().free];
    TT.to(ogre.id, TT.cora); TT.rig(0.7); const hp0 = ogre.hp; Battle.extra('fx:Ready trigger'); await settled(); Battle.pick(ogre.id); await settled(); Battle.castPicked(); await settled(); TT.rig(null);
    out.cast = [ogre.hp < hp0, TT.used(), free(), Battle.turn().reaction, Ready.state()];
    // never triggered: the free cast is gone, no slot is touched; with it gone the next one takes a slot
    delete gb.freeUsed; TT.to(TT.cora); TT.fresh(); await TT.pickReady('Spell: Guiding Bolt'); TT.to(ogre.id, TT.cora); m0 = TT.mark(); TT.to(TT.cora); out.never = [TT.log(m0).slice(0, 200), TT.used(), free(), Ready.state()];
    TT.fresh(); await TT.pickReady('Spell: Guiding Bolt'); out.slot = [TT.used(), !!Ready.state().free];
    // no slots at all: the free cast alone readies it
    Ready.drop(true); delete gb.freeUsed; S.spellSlots[1].max = 0; S.spellSlots[1].used = 0; S.spellSlots[2].max = S.spellSlots[3].max = 0; TT.fresh(); out.noSlots = await TT.pickReady('Spell: Guiding Bolt'); endCombat();
    return out;
  });
  ok(r.pick === 'ok' && r.set[0] === '0,0,0' && r.set[1] === false && r.set[2] && r.set[3], 'readying a spell with a free cast spends the free cast, not a slot', r.set);
  ok(r.cast[0] && r.cast[1] === '0,0,0' && r.cast[2] === false && r.cast[3] === true && !r.cast[4], 'released: it resolves, no slot in all, the free cast stays spent, the Reaction is spent', r.cast);
  ok(/its free cast spent/.test(r.never[0]) && r.never[1] === '0,0,0' && r.never[2] === false && !r.never[3], 'never triggered: the free cast is lost, no slot', r.never);
  ok(r.slot[0] === '1,0,0' && !r.slot[1] && r.noSlots === 'ok', 'free cast used: the next readied one takes a slot; with no slots the free cast alone readies it', [r.slot, r.noSlots]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
