// Bastion crafting needs the item's spells prepared, the DMG items that were missing, a foe that stands up from Prone spends half
// its Speed (js/party.js, js/range.js), "you"/"them" in the log (pron in js/utils.js), and a stalker counts an off-screen hero's
// features in their Speed (js/range.js). Run: node tests/bastion-prone-pronouns.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };

  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 14, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 901, name: 'Longsword', range: 'melee', dmgDice: '1d8', dmgType: 'slashing', ability: 'str', isProf: true }], trackers: [] });
    const sync = async () => { const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
      await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    applyCharData(TT.hero('Bram', 'Fighter', 9)); await sync();
    addAlly(); applyCharData(TT.hero('Mo', 'Monk', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.mo] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    // a fight with one foe, on the foe's turn (foeTurn) or the hero's
    TT.fight = (name, dist, foesTurn) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); $('charHP').value = 60; S.conditions = {}; S.effects = []; hpChanged(true);
      $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[0]; e.hp = e.maxHp = 200; e.fearless = true;
      P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); e.dist = dist;
      for (let k = 0; k < 6 && (foesTurn ? String((S.combat.order[S.combat.turn] || {}).id) !== String(e.id) : !(P.activeId === TT.bram && Battle.myTurn())); k++) { nextTurn(); clearTimeout(autoTimer); if (!foesTurn && P.activeId !== TT.bram && String((S.combat.order[S.combat.turn] || {}).id) === String(TT.bram)) switchMember(TT.bram, true); }
      if (P.activeId !== TT.bram) switchMember(TT.bram, true);
      if (S.fx) S.fx.reactionUsed = false; delete e._mv; return e;
    };
  });

  // ---------- pronouns ----------
  let r = await ev(() => {
    const run = name => {
      $('charName').value = name; TT.fight('Wolf', 60, false); const t = Battle.turn(); t.action = false; t.bonus = false; t.move = 0;
      const m = TT.mark(); Battle.standard('dodge'); setCondition('prone', true, 'manual', null, true); standUp(); Hazards.ignite(); Hazards.douse(); return TT.log(m);
    };
    const you = run(''), bob = run('Bob'); $('charName').value = 'Bram'; endCombat();
    return { you, bob, pron: [pron('You', 'you', 'them'), pron('', 'your', 'their'), pron('Bob', 'you', 'them')].join() };
  });
  ok(r.pron === 'you,your,them', 'pron: "you" for a sheet with no name, the third person for a name', r.pron);
  ok(/You take the Dodge action: attacks against you have Disadvantage until your next turn/.test(r.you) && /You stand up \(uses half your Speed\)/.test(r.you)
    && /start of each of your turns/.test(r.you) && !/\b(them|their|they)\b/.test(r.you), 'no name: "attacks against you... your next turn", "uses half your Speed"', r.you);
  ok(/Bob takes the Dodge action: attacks against them have Disadvantage until their next turn/.test(r.bob) && /Bob stands up \(uses half their Speed\)/.test(r.bob)
    && /start of each of their turns/.test(r.bob), 'a name: "attacks against them... their next turn", "uses half their Speed"', r.bob);

  // ---------- a Prone foe stands up for half its Speed ----------
  // the sheet's own tactics: the Toolbox AI's d100 could have it Dodge or hold instead of closing in (solo/solo.js)
  r = await ev(() => {
    const s = window.SoloDM && SoloDM.solo, was = s && s.settings.tactics; if (s) s.settings.tactics = 'engine';
    const e = TT.fight('Wolf', 30, true); e.conditions = { prone: true }; const m = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer);
    const out = { log: TT.log(m), moved: e._mv && e._mv.moved, dashed: e._mv && e._mv.dashed, prone: !!(e.conditions || {}).prone, dist: e.dist };
    const f = TT.fight('Wolf', 25, true); f.conditions = {}; const m2 = TT.mark(); autoMonsterTurn(f); clearTimeout(autoTimer);
    out.standing = { log: TT.log(m2), moved: f._mv && f._mv.moved };
    endCombat(); Range.foeSpend(f, 10); out.offTurn = f._mv.moved === out.standing.moved; if (s) s.settings.tactics = was; return out;
  });
  ok(r.log && /Wolf stands up \(uses half its Speed\)/.test(r.log) && !r.prone, 'a Prone Wolf stands up on its turn', r);
  ok(r.moved === 45 && r.dashed && !/Bite/.test(r.log), 'standing costs 20 of its 40 ft: 25 ft away it has to Dash and can\'t bite this turn', r);
  ok(r.standing && r.standing.moved === 20 && /Bite/.test(r.standing.log), 'a Wolf that is not Prone walks the 20 ft and bites', r.standing);
  ok(r.offTurn, 'outside combat nothing is spent');

  // ---------- Bastion: the item's spells prepared ----------
  r = await ev(() => {
    $('charLevelNum').value = '9'; $('cur-gp').value = 5000; Bastion.found('Keep', ['Bedroom', 'Kitchen'], ['workshop']);
    const st = Bastion.state(), w = st.special.findIndex(f => f.key === 'workshop'), order = [{ i: w, id: 'magic', item: 'Instrument of the Bards (Doss Lute)' }];
    S.spells = []; let m = TT.mark(); Bastion.turn(order); const no = TT.log(m), busy = !!st.special[w].work;
    const helm = Tools.unprepared(Object.values(SRDEngine.ITEMS).find(x => x.name === 'Helm of Comprehending Languages')).join();
    st.special.forEach(f => { delete f.work; f.last = 0; });
    S.spells = ['Fly', 'Invisibility', 'Levitate', 'Protection from Evil and Good', 'Animal Friendship', 'Protection from Energy', 'Protection from Poison'].map(name => ({ name, prepared: true }));
    m = TT.mark(); Bastion.turn(order); const yes = TT.log(m), busy2 = !!st.special[w].work; S.spells = []; return { no, busy, helm, yes, busy2 };
  });
  ok(/Instrument of the Bards \(Doss Lute\) casts Fly, Invisibility, Levitate, Protection from Evil and Good, Animal Friendship, Protection from Energy, Protection from Poison: \w+ needs them prepared/.test(r.no)
    && r.busy === false, 'without the spells prepared the Workshop refuses the item', r);
  ok(r.helm === 'Comprehend Languages', '"Cast Comprehend Languages" with a capital counts too (Helm of Comprehending Languages)', r.helm);
  ok(r.busy2 === true && /Crafting Instrument of the Bards/.test(r.yes), 'with them prepared the item is started', r);

  // ---------- the DMG items that were missing ----------
  r = await ev(() => {
    const names = k => Bastion.craftable(k).map(x => x.name), item = nm => Object.values(SRDEngine.ITEMS).find(x => x.name === nm);
    return { smi: names('smithy'), wor: names('workshop'), sac: names('sacristy'), arc: names('arcaneStudy'),
      rar: ['Quaal\'s Feather Token (Anchor)', 'Quaal\'s Feather Token (Bird)', 'Instrument of the Bards (Ollamh Harp)', 'Keoghtom\'s Ointment', 'Instruments of the Bards', "Quaal's Feather Token"].map(nm => (item(nm) || {}).rarity) };
  });
  const has = (l, y, no) => y.every(x => l.includes(x)) && !no.some(x => l.includes(x));
  ok(r.smi && has(r.smi, ['Dread Helm', "Veteran's Cane"], ['Pole of Angling']), 'Smithy: Dread Helm and Veteran\'s Cane', r.smi);
  ok(r.wor && has(r.wor, ["Veteran's Cane", 'Pole of Angling', 'Pole of Collapsing', "Quaal's Feather Token (Anchor)", "Quaal's Feather Token (Fan)", "Quaal's Feather Token (Tree)",
    'Instrument of the Bards (Doss Lute)', 'Instrument of the Bards (Fochlucan Bandore)', 'Instrument of the Bards (Mac-Fuirmidh Cittern)'],
  ["Quaal's Feather Token (Bird)", "Quaal's Feather Token", 'Instrument of the Bards (Cli Lyre)', 'Dread Helm']), 'Workshop: the poles, the Uncommon feather tokens and bard instruments', r.wor);
  ok(r.sac && has(r.sac, ["Keoghtom's Ointment"], []) && has(r.arc, ["Quaal's Feather Token (Anchor)"], ["Quaal's Feather Token (Whip)"]), "Sacristy: Keoghtom's Ointment; Arcane Study: the Uncommon tokens", { s: r.sac, a: r.arc });
  ok(r.rar && r.rar.join() === 'uncommon,rare,legendary,uncommon,rare,rare', 'rarities follow the DMG tables, and the old entries stay for saves', r.rar);

  // ---------- a stalker and an off-screen Monk ----------
  r = await ev(() => {
    const e = TT.fight('Night Hag', 20, true); e.hp = e.maxHp = 112; e.fearless = false;
    const s = SoloDM.solo; s.settings.tactics = 'auto'; if (s.state.combat) s.state.combat.round = 1; if (!s.mind(e.id)) s.intention({ id: e.id, name: e.name, type: 'Fiend', hp: 112, maxHp: 112 }, { log: false });
    Object.assign(s.mind(e.id), { tag: 'stalk', fled: false, surrendered: false });
    switchMember(TT.mo, true); FX.setArmor('none'); const own = FX.speed(), arm = FX.profile ? FX.profile().armor : '?'; switchMember(TT.bram, true);
    const sheet = Terrain.speedsOf(TT.mo).walk, fx = FX.speedOf(TT.mo), m = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); const out = { own, arm, sheet, fx, dist: e.dist, log: TT.log(m) }; endCombat(); return out;
  });
  ok(r.sheet === 30 && r.fx >= 40 && r.fx === r.own, 'the off-screen Monk: sheet Speed 30; with Unarmored Movement the same Speed as on screen', r);
  ok(r.dist === 50, 'the stalker uses all 30 ft of its Speed to back off to 50 ft (it stopped at 40 when the Monk counted as Speed 30)', r);

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`); await b.close(); process.exit(fails ? 1 : 0);
})();
