// "Pick a different one" lists, and the log naming the pick (audit batches 2 and 3).
//   1. Baabaa, Dungeonborn and Grimalkin: the three Variable Trait windows never offer a trait one of the others has,
//      so answering each with its first button gives three different traits
//   2. Thaumaturge: the three Tapestry's Threads are three different schools; Nimamancy's fourth and fifth differ from
//      those three and from each other (the list lives in two packs)
//   3. Tasseography: Libation Lifeblood still offers the Potent Potables beverage ("pick it again"): no distinct rule there
//   4. a sheet saved with the same trait three times loads as it was; Sync asks once for each later one, "Skip for now"
//      keeps the pick and says so in the log, the next Sync asks nothing and says nothing, the sheet saves and loads
//      with the picks, and Re-sync asks again and takes a different trait (the first one is never touched)
//   5. the log names the pick: a Variable Trait's use, Goliath's Giant Ancestry, a Tapestry's Thread button,
//      Strike of the Giants armed and cancelled, and the engine's own button list
// Skipped (and passes) when the private packs are not installed.
// Run: node tests/distinct-picks.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const IDS = ['3p-svac-baabaa', '3p-svac-dungeonborn', '3p-svac-grimalkin', '3p-svac-thaumaturge'];
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  const have = await ev(ids => ids.every(id => SRDEngine.content.packs().some(x => x.id === id)), IDS);
  if (!have) { console.log('SKIP: the private Baabaa / Dungeonborn / Grimalkin / Thaumaturge packs are not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

  await ev(() => {
    window.TT = {};
    const open = () => $('modalOverlay').style.display === 'flex';
    TT.wait = ms => new Promise(r => setTimeout(r, ms));
    // Runs a Sync and answers its windows. how: 'first' (the first button) or 'skip' (Skip for now, for a feature choice).
    // Returns the feature-choice windows it saw: [{ title, options }]
    TT.sync = async (how, force) => {
      const seen = []; let last = null;
      const t = setInterval(() => {
        if (!open()) { last = null; return; }
        if ($('asiOk')) { $('asiOk').click(); return; }
        const cs = [...document.querySelectorAll('#modalContent .modal-choice-btn')];
        if (cs.length) {
          const title = (document.querySelector('#modalContent p strong') || {}).textContent || '';
          if (last !== title) { last = title; seen.push({ title, options: cs.map(c => c.querySelector('strong').textContent) }); }
          const skip = document.querySelector('#modalContent .modal-skip');
          (how === 'skip' && skip ? skip : cs[0]).click(); last = null; return;
        }
        const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
        const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
      }, 5);
      await Promise.race([syncFeatures(!!force), TT.wait(8000)]); clearInterval(t); if (open()) closeModal();
      return seen;
    };
    TT.sheet = (cls, sub, lvl, extra) => applyCharData(Object.assign({ version: 3, name: 'T', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '12', speed: '30', hitDice: 'd8', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 16, wis: 14, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [{ id: 11, name: 'Mace', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }], trackers: [] }, extra || {}));
    TT.picks = re => Object.keys(S.choices).filter(k => re.test(k)).sort().map(k => S.choices[k]);
    TT.logLen = () => $('log').children.length;
    TT.logSince = k => [...$('log').children].slice(k).map(x => x.textContent);
    TT.last = () => { const l = $('log').lastElementChild; return l ? l.textContent : ''; };
  });
  const VT = '^Variable Trait';

  // ---------- 1: the three Variable Traits ----------
  for (const sp of ['Baabaa', 'Dungeonborn', 'Grimalkin']) {
    const r = await ev(async (sp, VT) => {
      TT.sheet('Fighter', '', 3, { race: sp });
      const seen = (await TT.sync('first')).filter(w => /^Variable Trait/.test(w.title));
      return { seen: seen.map(w => [w.title, w.options.length, w.options[0]]), picks: TT.picks(new RegExp(VT)), all: (SRDEngine.features.SPECIES[sp].find(t => /^Variable Trait/.test(t.name)) || {}).choices.length,
        offeredTaken: seen.some((w, i) => seen.slice(0, i).some(v => w.options.includes(v.options[0]))) };
    }, sp, VT);
    ok(r.picks.length === 3 && new Set(r.picks).size === 3, `${sp}: answering each Variable Trait window with its first button gives three different traits`, r.picks);
    ok(r.seen.length === 3 && r.seen[0][1] === r.all && r.seen[1][1] === r.all - 1 && r.seen[2][1] === r.all - 2 && !r.offeredTaken, `${sp}: a trait one of the others has is not offered again`, r.seen);
  }

  // ---------- 2: Tapestry's Thread ----------
  let r = await ev(async () => {
    TT.sheet('Thaumaturge', '', 9);
    const seen = (await TT.sync('first')).filter(w => /^Tapestry's Thread/.test(w.title));
    const three = TT.picks(/^Tapestry's Thread/);
    TT.sheet('Thaumaturge', 'Nimamancy', 17);
    const seen5 = (await TT.sync('first')).filter(w => /^Tapestry's Thread/.test(w.title));
    return { three, seen: seen.map(w => w.options.length), five: TT.picks(/^Tapestry's Thread/), seen5: seen5.map(w => [w.title, w.options.length]) };
  });
  ok(r.three.length === 3 && new Set(r.three).size === 3 && r.seen.join() === '8,7,6', 'Thaumaturge: three Tapestry\'s Threads, three different schools', r);
  ok(r.five.length === 5 && new Set(r.five).size === 5 && r.seen5.map(x => x[1]).sort().join() === '4,5,6,7,8', 'Nimamancy: the fourth and fifth threads differ from the first three and from each other', r);

  // ---------- 3: Tasseography picks its beverage again ----------
  r = await ev(async () => {
    TT.sheet('Thaumaturge', 'Tasseography', 18);
    const seen = (await TT.sync('first')).filter(w => /^(Potent Potables|Libation Lifeblood)/.test(w.title));
    return { seen: seen.map(w => [w.title, w.options.join()]), a: S.choices['Potent Potables'], b: S.choices['Libation Lifeblood'] };
  });
  ok(r.seen.length === 2 && r.seen[0][1] === r.seen[1][1] && r.a === 'Ale' && r.b === 'Ale', 'Tasseography: Libation Lifeblood still offers (and takes) the Potent Potables beverage', r);

  // ---------- 4: a sheet saved with the same trait three times ----------
  r = await ev(async () => {
    const same = { 'Variable Trait (1st)': 'Counting Sheep', 'Variable Trait (2nd)': 'Counting Sheep', 'Variable Trait (3rd)': 'Counting Sheep' };
    TT.sheet('Fighter', '', 3, { race: 'Baabaa', choices: Object.assign({}, same) });
    const out = { loaded: TT.picks(/^Variable Trait/) };
    let k = TT.logLen();
    const w1 = (await TT.sync('skip')).filter(w => /^Variable Trait/.test(w.title));
    out.asked = w1.map(w => [w.title, w.options.includes('Counting Sheep')]); out.kept = TT.picks(/^Variable Trait/);
    out.flag = TT.logSince(k).filter(t => /both have/.test(t)); out.cards = S.trackers.filter(t => /^Variable Trait/.test(t.name)).map(t => [t.name, t.max]);
    k = TT.logLen();
    const w2 = (await TT.sync('skip')).filter(w => /^Variable Trait/.test(w.title));
    out.again = w2.length; out.flagAgain = TT.logSince(k).filter(t => /both have/.test(t)).length;
    const saved = JSON.parse(JSON.stringify(gatherCharData({ log: false })));
    applyCharData(saved); out.reloaded = TT.picks(/^Variable Trait/); out.mark = JSON.stringify(S.choices._samePick || null);
    const w3 = (await TT.sync('skip')).filter(w => /^Variable Trait/.test(w.title)); out.afterLoad = w3.length;
    const w4 = (await TT.sync('first', true)).filter(w => /^Variable Trait/.test(w.title));
    out.resync = w4.map(w => w.title); out.fixed = TT.picks(/^Variable Trait/); out.markAfter = JSON.stringify(S.choices._samePick || null);
    out.cardsAfter = S.trackers.filter(t => /^Variable Trait/.test(t.name)).map(t => [t.name, t.max]);
    return out;
  });
  ok(r.loaded.join() === 'Counting Sheep,Counting Sheep,Counting Sheep', 'an old sheet with the same trait three times loads with its picks', r.loaded);
  ok(r.asked.length === 2 && /already your Variable Trait \(1st\)/.test(r.asked[0][0]) && r.asked.every(a => a[1] === false), 'Sync asks the second and third trait for a different pick, without offering the taken one', r.asked);
  ok(r.kept.join() === r.loaded.join() && r.flag.length === 2, '"Skip for now" keeps every pick and the log says which two features share one', { kept: r.kept, flag: r.flag });
  ok(r.again === 0 && r.flagAgain === 0, 'the next Sync asks nothing and logs nothing about it', r);
  ok(r.reloaded.join() === r.loaded.join() && r.afterLoad === 0 && /Counting Sheep/.test(r.mark), 'the sheet saves and loads with the picks and the answer', { reloaded: r.reloaded, mark: r.mark });
  ok(r.resync.length === 2 && r.fixed[0] === 'Counting Sheep' && new Set(r.fixed).size === 3 && r.markAfter === 'null', 'Re-sync asks again: the later two take different traits, the first is untouched', { resync: r.resync, fixed: r.fixed });
  ok(r.cards.filter(c => c[1] === 1).length === 3 && r.cardsAfter.filter(c => c[1] === 1).length === 1, 'three Counting Sheep use cards before, one after', { before: r.cards, after: r.cardsAfter });

  // ---------- 5: the log names the pick ----------
  r = await ev(async () => {
    const out = {};
    TT.sheet('Fighter', '', 3, { race: 'Baabaa', choices: { 'Variable Trait (1st)': 'Counting Sheep', 'Variable Trait (2nd)': 'Wake Up', 'Variable Trait (3rd)': 'Wooly Coat' } });
    await TT.sync('first');
    FX.use('Variable Trait (1st)'); out.trait = TT.last();
    const card = S.trackers.find(t => t.name === 'Variable Trait (2nd)'); useFeature(card.id); await TT.wait(30); out.card = TT.last();   // the card's own button (js/play.js)
    TT.sheet('Fighter', '', 3, { race: 'Goliath', choices: { 'Giant Ancestry': "Hill's Tumble" } });
    await TT.sync('first');
    useFeature(S.trackers.find(t => t.name === 'Giant Ancestry').id); await TT.wait(30); out.giant = TT.last();
    TT.sheet('Thaumaturge', '', 1, { choices: { "Tapestry's Thread": 'Conjuration' } });
    await TT.sync('first');
    FX.use("Tapestry's Thread"); out.thread = TT.last();
    out.labels = SRDEngine.features.usable(FX.profile()).filter(u => u.choice).map(u => u.label);
    if (SRDEngine.features.FEATS['Strike of the Giants']) {
      TT.sheet('Fighter', '', 4, { feats: [{ name: 'Strike of the Giants', level: 4, source: 'asi' }], choices: { 'Strike of the Giants': 'Fire Strike' } });
      await TT.sync('first');
      FX.use('Strike of the Giants'); out.arm = TT.last(); out.armed = JSON.stringify(FX.host().st.armed || {});
      FX.use('Strike of the Giants'); out.disarm = TT.last(); out.armedAfter = JSON.stringify(FX.host().st.armed || {});
    }
    return out;
  });
  ok(/Variable Trait \(1st\): Counting Sheep/.test(r.trait), 'a Variable Trait\'s use names the trait', r.trait);
  ok(/Variable Trait \(2nd\): Wake Up \(0\/1 left\)/.test(r.card), 'and so does the card\'s own button', r.card);
  ok(/Giant Ancestry: Hill's Tumble/.test(r.giant), 'Giant Ancestry\'s use names the boon', r.giant);
  ok(/Tapestry's Thread: Conjuration/.test(r.thread) && r.labels.includes("Tapestry's Thread: Conjuration"), 'a Tapestry\'s Thread button names its school (sheet and engine)', { thread: r.thread, labels: r.labels });
  if (r.arm !== undefined) {
    ok(/Strike of the Giants: Fire Strike ready/.test(r.arm) && /"Strike of the Giants":true/.test(r.armed), 'Strike of the Giants armed: the log names the strike, the armed key is unchanged', { arm: r.arm, armed: r.armed });
    ok(/Strike of the Giants: Fire Strike cancelled/.test(r.disarm) && r.armedAfter === '{}', 'and cancelled', { disarm: r.disarm });
  } else console.log('SKIP: Glory of the Giants pack not installed (Strike of the Giants)');

  // ---------- 6: a card whose feature name has brackets runs its action ----------
  r = await ev(async () => {
    TT.sheet('Fighter', '', 3, { race: 'Dungeonborn', choices: { 'Variable Trait (1st)': 'Displacing Illusion', 'Variable Trait (2nd)': 'Giantkin', 'Variable Trait (3rd)': 'Far Traveler' } });
    await TT.sync('first');
    const card = S.trackers.find(t => t.name === 'Variable Trait (1st)'), k = TT.logLen();
    const out = { handles: FX.handles(card), cost: FX.costOf(card) };
    useFeature(card.id); await TT.wait(30); out.log = TT.logSince(k).join(' '); out.used = card.used;
    return out;
  });
  ok(r.handles === true && r.cost === 'bonus', 'a Variable Trait card with a Bonus Action is run by the feature rules, as a Bonus Action', r);
  ok(/Displacing Illusion \(0\/1 left\).*attacks against you have Disadvantage/.test(r.log) && r.used === 1, 'its button runs the action (not only the use counter), once', r);

  // ---------- 7: an older Thaumaturge sheet's cards named with a pick ----------
  r = await ev(async () => {
    const sub = Object.keys(SRDEngine.features.SUBCLASSES).find(n => SRDEngine.features.SUBCLASSES[n].cls === 'Thaumaturge');
    const card = (id, name) => ({ id, name, desc: 'x', max: 0, used: 0, source: 'Thaumaturge' });
    const names = () => S.trackers.map(t => t.name).filter(n => /Tapestry|My Note/.test(n)).sort();
    const out = {};
    // the real picks are stored: the cards disagree with them and go
    TT.sheet('Thaumaturge', sub, 9, { choices: { "Tapestry's Thread": 'Evocation', "Tapestry's Thread (Secondary)": 'Illusion', "Tapestry's Thread (Tertiary)": 'Necromancy' },
      trackers: [card(1, "Tapestry's Thread (Abjuration)"), card(2, "Tapestry's Thread (Secondary) (Abjuration)"), card(3, 'My Note (Abjuration)')] });
    out.asked = (await TT.sync('first')).filter(w => /Tapestry/.test(w.title)).length; out.picks = TT.picks(/^Tapestry/); out.cards = names();
    // no pick stored: the card's pick is kept, and nothing is asked
    TT.sheet('Thaumaturge', sub, 9, { trackers: [card(1, "Tapestry's Thread (Abjuration)"), card(2, "Tapestry's Thread (Secondary) (Illusion)"), card(3, "Tapestry's Thread (Tertiary) (Divination)")] });
    out.asked2 = (await TT.sync('first')).filter(w => /Tapestry/.test(w.title)).length; out.picks2 = TT.picks(/^Tapestry/); out.cards2 = names();
    return out;
  });
  const THREADS = ["Tapestry's Thread", "Tapestry's Thread (Secondary)", "Tapestry's Thread (Tertiary)"];
  ok(r.asked === 0 && r.picks.join() === 'Evocation,Illusion,Necromancy' && r.cards.join() === ['My Note (Abjuration)', ...THREADS].join(), 'Sync drops the old cards named with a pick, keeps the stored picks and leaves other cards alone', r);
  ok(r.asked2 === 0 && r.picks2.join() === 'Abjuration,Illusion,Divination' && r.cards2.join() === THREADS.join(), 'with no stored pick the old card\'s pick is kept before the card goes', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
