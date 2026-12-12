// The environment (SRD 5.2.1 Environmental Effects): js/hazards.js 🌦️ Environment, js/situations.js strong wind,
// js/terrain.js slippery ice. Run: node tests/environment.test.js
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
    TT.clean = () => { switchMember(TT.bram, true); if (S.fx) delete S.fx.haz; S.exhaustion = 0; S.conditions = {}; $('charHP').value = 60; $('charTempHP').value = 0; hpChanged(true); };
    TT.hp = () => +$('charHP').value;
    TT.btns = () => [...document.querySelectorAll('#modalContent button[data-h]')].map(b => b.dataset.h).join();
    TT.press = async k => { Hazards.open(); await settled(); const b = document.querySelector(`#modalContent button[data-h="${k}"]`); if (!b) { closeModal(); return false; } b.click(); await settled(); return true; };
    TT.toBram = () => { for (let k = 0; k < 12; k++) { nextTurn(); clearTimeout(autoTimer); if (String((S.combat.order[S.combat.turn] || {}).id) === String(TT.bram)) break; } if (P.activeId !== TT.bram) switchMember(TT.bram, true); };
  });
  await ev(() => { TT.env = () => { P.env = {}; }; TT.lines = from => TT.log(from); TT.exh = () => P.members.map(m => { switchMember(m.id, true); return +S.exhaustion || 0; }); });

  // ---------- 1. the box ----------
  let r = await ev(async () => {
    const out = {}; TT.clean(); TT.env(); if (S.combat.active) endCombat();
    Hazards.open(); await settled(); out.env = !!document.querySelector('#modalContent button[data-h="env"]'); document.querySelector('#modalContent button[data-h="env"]').click(); await settled();
    out.title = $('modalContent').innerText; out.boxes = [...document.querySelectorAll('#modalContent input[data-env]')].map(x => x.dataset.env).join(); out.exp = document.querySelectorAll('#modalContent input[data-exp]').length;
    document.querySelector('#modalContent input[data-env="cold"]').click(); await settled(); out.cold = !!Hazards.env().cold; out.chip = /Extreme cold/.test(Situations.sceneHTML());
    closeModal(); return out;
  });
  ok(r.env && r.boxes === 'cold,heat,rain,wind,sand,alt' && r.exp === 2 && r.cold && r.chip, 'the Hazards box opens 🌦️ Environment: six settings, who is exposed; ticking one keeps it and shows a chip in the fight bar', r);

  // ---------- 2. extreme cold ----------
  r = await ev(() => {
    const out = {}; TT.clean(); P.members.forEach(m => { switchMember(m.id, true); S.exhaustion = 0; S.effects = []; }); switchMember(TT.bram, true); TT.env(); Hazards.setEnv('cold', true);
    TT.rig(0.01); const m0 = TT.mark(); out.res = Hazards.hour(); out.l = TT.lines(m0); out.exh = TT.exh();
    switchMember(TT.cora, true); S.effects = [{ name: 'Protection from Energy', mods: { resist: ['cold'] } }]; switchMember(TT.bram, true);
    const m1 = TT.mark(); out.res2 = Hazards.hour(); out.l2 = TT.lines(m1); out.exh2 = TT.exh();
    Hazards.env().skip = { [TT.bram]: true }; const m2 = TT.mark(); Hazards.hour(); out.l3 = TT.lines(m2); out.exh3 = TT.exh(); delete Hazards.env().skip;
    TT.rig(null); return out;
  });
  ok(r.res.join() === 'false,false' && /DC 10/.test(r.l) && r.exh.join() === '1,1', 'an hour of extreme cold: a DC 10 Constitution save each, a failure is 1 Exhaustion level', [r.exh, r.l.slice(0, 300)]);
  ok(r.exh2.join() === '2,1' && /Cora: Resistance or Immunity to Cold damage, no save/.test(r.l2), 'Resistance to Cold damage: no save', [r.exh2, r.l2]);
  ok(r.exh3.join() === '2,1' && !/Bram/.test(r.l3), 'a member unticked as not exposed makes no save (Cora still resists Cold)', [r.exh3, r.l3]);

  // ---------- 3. extreme heat ----------
  r = await ev(() => {
    const out = {}; P.members.forEach(m => { switchMember(m.id, true); S.exhaustion = 0; S.effects = []; }); switchMember(TT.bram, true); TT.env(); Hazards.setEnv('heat', true);
    TT.rig(0.15); const m0 = TT.mark(); Hazards.hour(); Hazards.hour(); out.l = TT.lines(m0); out.exh = TT.exh();   // d20 4: +2 CON = 6
    Hazards.drinkInHeat(); out.hours = Hazards.env().heatHours;
    switchMember(TT.cora, true); S.effects = [{ name: 'Fire Shield', mods: { resist: ['fire'] } }]; switchMember(TT.bram, true);
    const m1 = TT.mark(); Hazards.hour(); out.l2 = TT.lines(m1); out.exh2 = TT.exh();
    TT.rig(null); return out;
  });
  ok(/Hour 1 in extreme heat.*DC 5/.test(r.l) && /Hour 2 .*DC 6/.test(r.l) && r.exh.join() === '0,0', 'extreme heat: DC 5 the first hour, 6 the second (a 6 passes both)', r.l.split('\n').filter(x => /Hour|DC/.test(x)).join(' | '));
  ok(r.hours === undefined && /Hour 1 in extreme heat/.test(r.l2) && /Cora: Resistance or Immunity to Fire damage, no save/.test(r.l2), 'drinkable water starts the count again; Resistance to Fire damage needs no save', r.l2);
  r = await ev(() => { const ok = /Disadvantage/; const old = FX.profile; FX.profile = () => Object.assign({}, old(), { armor: 'heavy' }); P.members.forEach(m => { switchMember(m.id, true); S.effects = []; }); switchMember(TT.bram, true); TT.env(); Hazards.setEnv('heat', true); const m0 = TT.mark(); Hazards.hour(); FX.profile = old; return TT.lines(m0); });
  ok(/Disadvantage: heavy armor|heavy armor/.test(r) && /\[\d+,\d+\]/.test(r), 'in Medium or Heavy armor the heat save has Disadvantage', r.slice(0, 300));

  // ---------- 4. deep water, frigid water, altitude, thin ice ----------
  r = await ev(() => {
    const out = {}; P.members.forEach(m => { switchMember(m.id, true); S.exhaustion = 0; S.effects = []; }); switchMember(TT.cora, true); out.sp0 = $('charSpeed').value; $('charSpeed').value = '30ft, swim 30'; switchMember(TT.bram, true); TT.env();
    TT.rig(0.01); const m0 = TT.mark(); Hazards.deepWater(); out.l = TT.lines(m0); out.exh = TT.exh();
    switchMember(TT.cora, true); $('charSpeed').value = out.sp0; switchMember(TT.bram, true);
    P.members.forEach(m => { switchMember(m.id, true); S.exhaustion = 0; }); switchMember(TT.bram, true);
    for (let i = 0; i < 14; i++) Hazards.frigidMinute([TT.bram]); out.f14 = TT.exh()[0];
    const m1 = TT.mark(); Hazards.frigidMinute([TT.bram]); out.f15 = TT.exh()[0]; out.lf = TT.lines(m1); Hazards.outOfWater(); out.fr = Hazards.env().frigid;
    P.members.forEach(m => { switchMember(m.id, true); S.exhaustion = 0; }); switchMember(TT.bram, true);
    Hazards.setEnv('alt', true); const m2 = TT.mark(); Hazards.altitudeDay(6); out.la = TT.lines(m2); out.exa = TT.exh();
    Hazards.setAcclim(true); const m3 = TT.mark(); Hazards.altitudeDay(6); out.la2 = TT.lines(m3);
    TT.rig(null); const t = Hazards.thinIce(); out.ice = t >= 30 && t <= 300 && t % 10 === 0;
    return out;
  });
  ok(/Cora: a Swim Speed, no save/.test(r.l) && r.exh.join() === '1,0', 'an hour swimming in deep water: DC 10 Constitution save or 1 Exhaustion level; a Swim Speed needs none', [r.exh, r.l]);
  ok(r.f14 === 0 && r.f15 === 1 && /minute 15/.test(r.lf) && r.fr === undefined, 'frigid water: free for minutes equal to the Constitution score (14), then a DC 10 save each minute', [r.f14, r.f15, r.lf]);
  ok(/count as \*?\*?12/.test(r.la) && /A long day.*4 hours/.test(r.la) && r.exa.join() === '4,4' && /Not more than 8 hours/.test(r.la2), 'high altitude: 6 hours count as 12, a long day of 4 hours; acclimated, 6 are 6', [r.la, r.exa, r.la2]);
  ok(r.ice, 'thin ice holds 3d10 × 10 lb');

  // ---------- 5. rain and sandstorm: Perception ----------
  r = await ev(() => {
    const out = {}; TT.clean(); TT.env(); Hazards.setEnv('rain', true);
    let m = TT.mark(); quickRoll('wis', false, 'perception'); out.p = TT.lines(m); m = TT.mark(); quickRoll('wis', false, 'insight'); out.i = TT.lines(m);
    TT.env(); Hazards.setEnv('sand', true); out.wind = Hazards.windy(); m = TT.mark(); quickRoll('wis', false, 'perception'); out.s = TT.lines(m);
    TT.env(); m = TT.mark(); quickRoll('wis', false, 'perception'); out.n = TT.lines(m);
    return out;
  });
  ok(/Disadvantage.*heavy precipitation/.test(r.p) && !/precipitation/.test(r.i), 'heavy precipitation: Disadvantage on Wisdom (Perception) checks, not on other checks', [r.p, r.i]);
  ok(/sandstorm/.test(r.s) && r.wind && !/Disadvantage/.test(r.n), 'a sandstorm is a strong wind with Disadvantage on Perception; clear weather, none', [r.s, r.n]);

  // ---------- 6. strong wind: ranged weapon attacks ----------
  r = await ev(async () => {
    const out = {}; TT.clean(); TT.env(); const es = TT.fight(['Ogre'], 5, TT.bram); es[0].hp = es[0].maxHp = 300;
    Hazards.setEnv('wind', true);
    out.pcR = Situations.pcAttack({}, { ranged: true }, es[0]); out.pcM = Situations.pcAttack({}, { ranged: false, dmgType: 'Slashing' }, es[0]);
    out.foeR = Situations.foeAttack(es[0], { name: 'Javelin' }, true); out.foeS = Situations.foeAttack(es[0], { name: 'Ray', spell: true }, true); out.foeM = Situations.foeAttack(es[0], { name: 'Greatclub' }, false);
    P.underwater = true; out.uw = Situations.pcAttack({}, { ranged: true }, es[0]); delete P.underwater;
    S.weapons = [{ id: 902, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }]; es[0].dist = 30; TT.fresh();
    const m = TT.mark(); FX.attackWith(S.weapons[0]); await settled(); out.l = TT.lines(m);
    return out;
  });
  ok(r.pcR && /strong wind/.test(r.pcR.dis) && !r.pcM && r.foeR && r.foeR.dis.join().includes('strong wind') && !r.foeS && !r.foeM, 'strong wind: Disadvantage on ranged weapon attacks, yours and a foe\'s; not melee, not a spell attack', r);
  ok(/underwater \(ranged weapon\), strong wind/.test(r.uw && r.uw.dis), 'underwater and windy: both reasons', r.uw);
  ok(/Disadvantage[^\n]*strong wind/.test(r.l), 'a real Longbow shot in the wind rolls with Disadvantage', r.l.slice(0, 300));

  // ---------- 7. strong wind: flyers fall; slippery ice ----------
  r = await ev(async () => {
    const out = {}; TT.clean(); TT.env(); const es = TT.fight(['Ogre'], 5, TT.bram); es[0].hp = es[0].maxHp = 300; P.autoMonsters = false;
    if (!BattleMap.on || !BattleMap.on()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(); Terrain.clear(); st.tokens[String(TT.bram)] = { x: 2, y: 2, z: 30, flying: true }; st.tokens[String(TT.cora)] = { x: 2, y: 8 }; st.tokens['e:' + es[0].id] = { x: 10, y: 10 };
    out.air = Terrain.airborne(TT.bram);
    let m = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.calm = TT.lines(m); out.z1 = st.tokens[String(TT.bram)].z;
    TT.toBram(); Hazards.setEnv('wind', true); const hp0 = +$('charHP').value; m = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.wind = TT.lines(m); out.z2 = st.tokens[String(TT.bram)].z;
    switchMember(TT.bram, true); out.hurt = +$('charHP').value < hp0; out.prone = isOn(S.conditions.prone); S.conditions = {};
    TT.env();
    // slippery ice: a column at x = 4
    for (let y = 0; y < st.rows; y++) Terrain.set(4, y, 'ice'); BattleMap.update();
    TT.toBram(); st.tokens[String(TT.bram)] = { x: 2, y: 2 }; TT.fresh(); S.conditions = {};
    TT.rig(0.01); m = TT.mark(); out.drop = BattleMap.drop(String(TT.bram), 6, 2); out.l = TT.lines(m); out.pos = [st.tokens[String(TT.bram)].x, st.tokens[String(TT.bram)].y]; out.p1 = isOn(S.conditions.prone); out.mv = Battle.turn().move;
    TT.rig(0.99); S.conditions = {}; TT.toBram(); st.tokens[String(TT.bram)] = { x: 3, y: 2 }; TT.fresh(); m = TT.mark(); BattleMap.drop(String(TT.bram), 5, 2); out.l2 = TT.lines(m); out.mv2 = Battle.turn().move; out.p2 = isOn(S.conditions.prone);
    // a jump over the ice touches only its landing square
    TT.rig(0.01); S.conditions = {}; TT.toBram(); st.tokens[String(TT.bram)] = { x: 3, y: 4 }; m = TT.mark();
    Terrain.go(String(TT.bram), [{ x: 4, y: 4, ft: 5 }, { x: 5, y: 4, ft: 10 }], null, { jump: true }); out.jump = TT.lines(m); out.jp = isOn(S.conditions.prone);
    st.tokens[String(TT.bram)] = { x: 2, y: 4 }; m = TT.mark(); Terrain.go(String(TT.bram), [{ x: 3, y: 4, ft: 5 }, { x: 4, y: 4, ft: 10 }], null, { jump: true }); out.land = TT.lines(m); S.conditions = {};
    // a foe starting its turn on the ice
    st.tokens['e:' + es[0].id] = { x: 4, y: 12 }; TT.rig(0.01); m = TT.mark(); Terrain.iceStart(es[0]); out.fl = TT.lines(m); out.fp = !!(es[0].conditions || {}).prone;
    m = TT.mark(); Terrain.iceStart(es[0]); out.again = TT.lines(m);
    out.draw = !!document.querySelector('#bmTerrain i.tr-ice');
    // a rider moving onto the ice: its horse makes the save, and a horse knocked Prone throws a rider who fails
    TT.rig(null); Terrain.clear(); endCombat(); switchMember(TT.bram, true); const horse = Mounts.buy('riding-horse', false); switchMember(TT.bram, true);
    TT.fight(['Ogre'], 30, TT.bram); P.autoMonsters = false; if (!BattleMap.on()) BattleMap.toggle(); await settled();
    const st2 = BattleMap.state(); for (let y = 0; y < st2.rows; y++) Terrain.set(4, y, 'ice');
    st2.tokens[String(TT.bram)] = { x: 2, y: 6 }; st2.tokens[String(horse.id)] = { x: 3, y: 6 }; st2.tokens['e:' + S.enemies[0].id] = { x: 12, y: 12 }; BattleMap.update(); TT.fresh(); out.mounted = Mounts.mount(horse.id);
    TT.rig(0.01); TT.fresh(); m = TT.mark(); BattleMap.drop(String(TT.bram), 5, 6); out.ride = TT.lines(m); out.still = !!Mounts.mountOf(TT.bram);
    switchMember(TT.bram, true); S.conditions = {}; if (Mounts.mountOf(TT.bram)) Mounts.dismount({ free: true });
    TT.rig(null); Terrain.clear(); return out;
  });
  ok(r.air && r.z1 === 30 && !/falls/.test(r.calm), 'no wind: a flyer stays up at the end of its turn', r.calm);
  ok(/falls 30 ft[^\n]*strong wind/.test(r.wind) && !r.z2 && r.hurt && r.prone, 'strong wind: still flying at the end of its turn, it falls (3d6, Prone)', r.wind.split('\n').find(x => /falls/.test(x)));
  ok(/moves onto slippery ice/.test(r.l) && r.p1 && r.pos.join() === '4,2' && /DC 10/.test(r.l), 'moving onto slippery ice: a DC 10 Dexterity save; failed, Prone, and the move stops there', [r.l, r.pos]);
  ok(r.mv2 === 15 && !r.p2 && /success/.test(r.l2), 'a success crosses it: the ice square is Difficult Terrain (10 + 5 = 15 ft)', [r.mv2, r.l2]);
  ok(r.mounted && /Riding Horse moves onto slippery ice/i.test(r.ride) && /Riding Horse: Dexterity Save/i.test(r.ride) && !/Bram: Dexterity Save \(slippery ice\)/.test(r.ride) && /stay on/.test(r.ride) && !r.still, 'a mounted rider: the horse makes the slippery ice save; it falls Prone and the rider who fails is thrown', [r.mounted, r.ride, r.still]);
  ok(r.jump === '' && !r.jp && /moves onto slippery ice/.test(r.land), 'a jump over the ice makes no save; landing on it does', [r.jump, r.land]);
  ok(r.fp && /starts its turn on slippery ice/.test(r.fl) && r.again === '' && r.draw, 'a foe starting its turn on the ice saves or falls Prone, once a turn; the ice is drawn on the map', [r.fl, r.again, r.draw]);

  // ---------- 8. fear and mental stress ----------
  r = await ev(async () => {
    const out = {}; TT.clean(); TT.env(); if (S.combat.active) endCombat(); P.members.forEach(m => { switchMember(m.id, true); S.conditions = {}; S.effects = []; $('charHP').value = 60; hpChanged(true); }); switchMember(TT.bram, true);
    Hazards.open(); await settled(); document.querySelector('#modalContent button[data-h="fear"]').click(); await settled(); out.box = !!$('fsGo'); $('fsDC').value = 20; $('fsDC').onchange(); out.dice = $('fsDice').value; closeModal();
    TT.rig(0.01); let m = TT.mark(); Hazards.fear({ kind: 'fear', dc: 15, label: 'the screaming skull', ids: [TT.bram] }); out.l = TT.lines(m); out.fr = isOn(S.conditions.frightened); out.mon = !!(S.conditions.frightened || {}).mon;
    S.conditions = {};
    // in a fight: repeated at the end of each turn
    const es = TT.fight(['Ogre'], 30, TT.bram); P.autoMonsters = false; TT.rig(0.01); Hazards.fear({ kind: 'fear', dc: 15, label: 'the dragon\'s roar', ids: [TT.bram] });
    out.rep = ((S.conditions.frightened || {}).mon || {}).rep; TT.rig(0.99); m = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.l2 = TT.lines(m); switchMember(TT.bram, true); out.fr2 = isOn(S.conditions.frightened); endCombat();
    // mental stress: Psychic damage, half on a success, Resistance
    TT.rig(0.01); S.conditions = {}; $('charHP').value = 60; hpChanged(true); m = TT.mark(); Hazards.fear({ kind: 'stress', dc: 15, dice: '3d6', half: true, ids: [TT.bram] }); out.hp1 = +$('charHP').value; out.l3 = TT.lines(m);
    TT.rig(0.99); $('charHP').value = 60; hpChanged(true); Hazards.fear({ kind: 'stress', dc: 10, dice: '1d6', half: true, ids: [TT.bram] }); out.hp2 = +$('charHP').value;
    // prolonged effects
    TT.rig(0.01); $('charHP').value = 60; hpChanged(true); Hazards.fear({ kind: 'stress', dc: 15, dice: '1d6', half: true, after: 'short', cond: 'stunned', ids: [TT.bram] }); out.st = S.conditions.stunned && S.conditions.stunned.rounds;
    Hazards.fear({ kind: 'stress', dc: 15, dice: '1d6', half: true, after: 'long', ids: [TT.bram] }); out.long = (S.effects.find(x => x.stress === 'long') || {}).rounds;
    m = TT.mark(); quickRoll('str', false, 'athletics'); out.chk = TT.lines(m);
    Hazards.fear({ kind: 'stress', dc: 15, dice: '1d6', half: true, after: 'indef', ids: [TT.bram] }); TT.rig(null);
    $('charHP').value = 60; hpChanged(true); takeLongRest(); await settled(); switchMember(TT.bram, true);
    out.afterRest = { stunned: isOn(S.conditions.stunned), long: (S.effects.find(x => x.stress === 'long') || {}).rounds, indef: !!S.effects.find(x => x.stress === 'indef') };
    Hazards.restore(false); out.lesser = S.effects.filter(x => x.stress).map(x => x.stress).join(); Hazards.restore(true); out.greater = S.effects.filter(x => x.stress).length;
    return out;
  });
  ok(r.box && r.dice === '9d6', 'the Hazards box opens 😱 Fear and mental stress; DC 20 suggests 9d6', r);
  ok(r.fr && !r.mon && /screaming skull/.test(r.l) && /Wisdom Save[^\n]*DC 15/.test(r.l), 'fear outside a fight: a Wisdom save or Frightened', r.l);
  ok(r.rep && r.rep.dc === 15 && r.rep.mode === 'each' && /again/.test(r.l2) && !r.fr2, 'fear in a fight: the save is repeated at the end of each of their turns, and a success ends it', [r.rep, r.l2]);
  ok(r.hp1 < 60 && r.hp1 >= 60 - 18 && /Psychic/.test(r.l3) && r.hp2 >= 57, 'mental stress: Psychic damage on a failure, half on a success', [r.hp1, r.hp2, r.l3]);
  ok(r.st >= 10 && r.st <= 100 && r.st % 10 === 0 && r.long >= 6000 && r.long <= 60000 && /Disadvantage[^\n]*Mental stress/.test(r.chk), 'prolonged: Stunned for 1d10 minutes (rounds), Disadvantage on ability checks for 1d10 × 10 hours', [r.st, r.long, r.chk]);
  ok(!r.afterRest.stunned && r.afterRest.long === r.long - 4800 && r.afterRest.indef, 'a Long Rest ends the short-term effect and takes 8 hours off the long-term one; the indefinite one stays', [r.afterRest, r.long]);
  ok(r.lesser === 'indef' && r.greater === 0, 'Lesser Restoration ends the long-term effect, Greater Restoration the indefinite one', [r.lesser, r.greater]);

  // ---------- 9. kept with the party ----------
  await ev(() => { TT.env(); Hazards.setEnv('cold', true); Hazards.setEnv('wind', true); saveNow(); });
  await p.reload(); await settled(p);
  r = await ev(() => ({ cold: !!(window.Hazards && Hazards.env().cold), wind: Hazards.windy() }));
  ok(r.cold && r.wind, 'the environment is kept with the party after a reload', r);
  await ev(() => { P.env = {}; saveNow(); });

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
