// Base-game gaps from the rules recheck (PHB 2024 / SRD 5.2.1): first aid on a dying ally through the Help action
// (DC 10 Wisdom (Medicine), or a Healer's Kit with no check), and the spell slots of a single-class Eldritch Knight or
// Arcane Trickster (js/character.js sync, js/magic.js setSlotsForClass 'third'). Run: node tests/stabilize-thirdcaster.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await ev(() => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, more) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '40', maxHp: '40', ac: '14', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 14, dex: 14, con: 14, int: 14, wis: 12, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }, more || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    TT.slots = () => { const o = []; for (let i = 1; i <= 9; i++) if (S.spellSlots[i] && S.spellSlots[i].max) o.push(S.spellSlots[i].max); return o; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
  });

  // ---------- a single-class Eldritch Knight or Arcane Trickster gets its own slots ----------
  let r = await ev(async () => {
    const out = {};
    for (const [cls, sub, lv] of [['Fighter', 'Eldritch Knight', 3], ['Fighter', 'Eldritch Knight', 7], ['Rogue', 'Arcane Trickster', 13], ['Fighter', 'Champion', 7]]) {
      applyCharData(TT.hero('T', cls, lv, { subClass: sub })); $('charSubclass').value = sub; await TT.sync();
      out[`${sub} ${lv}`] = { slots: TT.slots(), ability: $('spellAbility').value };
    }
    return out;
  });
  ok(JSON.stringify(r['Eldritch Knight 3'].slots) === '[2]' && r['Eldritch Knight 3'].ability === 'int', 'Eldritch Knight 3: two level 1 slots, Intelligence', r['Eldritch Knight 3']);
  ok(JSON.stringify(r['Eldritch Knight 7'].slots) === '[4,2]', 'Eldritch Knight 7: 4 / 2', r['Eldritch Knight 7']);
  ok(JSON.stringify(r['Arcane Trickster 13'].slots) === '[4,3,2]', 'Arcane Trickster 13: 4 / 3 / 2', r['Arcane Trickster 13']);
  ok(JSON.stringify(r['Champion 7'].slots) === '[]', 'a Champion still has no slots', r['Champion 7']);

  // ---------- another subclass takes the slots away ----------
  r = await ev(async () => {
    const out = {};
    applyCharData(TT.hero('T', 'Fighter', 7, { subClass: 'Eldritch Knight' })); $('charSubclass').value = 'Eldritch Knight'; await TT.sync();
    $('charSubclass').value = 'Champion'; await TT.sync(); out.ek = TT.slots();
    applyCharData(TT.hero('T', 'Rogue', 13, { subClass: 'Arcane Trickster' })); $('charSubclass').value = 'Arcane Trickster'; await TT.sync();
    $('charSubclass').value = 'Thief'; await TT.sync(); out.at = TT.slots();
    // slots typed by hand that no third-caster has are kept
    applyCharData(TT.hero('T', 'Fighter', 7, { subClass: 'Champion' })); $('charSubclass').value = 'Champion'; S.spellSlots[1].max = 1; await TT.sync(); out.hand = TT.slots();
    return out;
  });
  ok(JSON.stringify(r.ek) === '[]', 'Eldritch Knight 7 changed to Champion: no slots left', r.ek);
  ok(JSON.stringify(r.at) === '[]', 'Arcane Trickster 13 changed to Thief: no slots left', r.at);
  ok(JSON.stringify(r.hand) === '[1]', 'a hand-set slot no third-caster has is kept', r.hand);

  // ---------- first aid on a dying ally ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Medic', 'Fighter', 5, { skills: { medicine: true }, inventory: [{ id: 501, name: "Healer's Kit", qty: 1 }] })); await TT.sync();
    addAlly(); applyCharData(TT.hero('Down', 'Fighter', 5), { keepShared: true }); await TT.sync(); saveNow();
    const [medic, down] = P.members.map(m => m.id); switchMember(medic, true);
    const ally = memberById(down); ally.data.hp = '0'; ally.data.deathSaves = { successes: 1, failures: 1 };
    // a fight, on the medic's turn (out of a fight nothing is spent)
    $('newEnemyName').value = 'Goblin'; onEnemyNameInput(); addEnemy(); P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
    startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(medic); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== medic) switchMember(medic, true);
    const fresh = () => Object.assign(Battle.turn(), { action: false, bonus: false });
    // the Help window offers first aid only for a dying ally
    Battle.standard('help'); out.offered = !!$('btAidAlly') && [...$('btAidAlly').options].map(o => o.value).includes(String(down)); closeModal();
    // Medicine: a sure success, then a sure failure
    const rnd = Math.random; Math.random = () => 0.99; fresh(); Battle.standard('help'); let m0 = TT.mark(); Battle.helpDo('aid'); out.aid = TT.log(m0); out.afterAid = Object.assign({}, ally.data.deathSaves);
    out.actionSpent = Battle.turn().action;
    ally.data.deathSaves = { successes: 0, failures: 2 }; Math.random = () => 0; fresh(); Battle.standard('help'); m0 = TT.mark(); Battle.helpDo('aid'); out.miss = TT.log(m0); out.afterMiss = Object.assign({}, ally.data.deathSaves); Math.random = rnd;
    // Healer's Kit: no check, one of its 10 uses
    fresh(); Battle.standard('help'); m0 = TT.mark(); Battle.helpDo('kit'); out.kit = TT.log(m0); out.afterKit = Object.assign({}, ally.data.deathSaves);
    out.kitLine = Object.assign({}, S.inventory.find(i => /Healer/.test(i.name)));
    // a stable ally is not offered again; nor a dead one
    fresh(); Battle.standard('help'); out.again = [...$('btAidAlly').options].length; closeModal(); endCombat();
    return out;
  });
  ok(r.offered, 'the Help window lists the dying ally for first aid');
  ok(/Medicine/.test(r.aid) && /Stable/.test(r.aid) && r.afterAid.successes === 3 && r.afterAid.failures === 0, 'a DC 10 Medicine success stabilizes them (both counts reset, as when three successes are rolled)', r);
  ok(r.actionSpent === true, 'first aid spends the action');
  ok(/still dying/.test(r.miss) && r.afterMiss.successes === 0 && r.afterMiss.failures === 2, 'a failed check leaves them dying', r);
  ok(/Healer's Kit/.test(r.kit) && !/Medicine/.test(r.kit) && r.afterKit.successes === 3 && r.kitLine.kitUses === 9, "a Healer's Kit stabilizes with no check and uses one of 10 uses", r);
  ok(r.again === 0, 'a stable ally is not offered first aid again', r.again);
  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await b.close(); process.exit(fails ? 1 : 0);
})();
