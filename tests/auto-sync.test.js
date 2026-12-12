// Features sync by themselves: a species, class or background change on the Character tab runs syncFeatures once the
// choice settles (arrowing through the list syncs only the last one), the old class's trackers and class skill picks go,
// hand-edited saves survive a species change and a level-up, a caster switched to a non-caster loses its slots, a
// multiclass keeps its second class, and the small ↻ Re-sync button repairs the saves.
// Run: node tests/auto-sync.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };

  await ev(() => {
    window.TT = {};
    // answers every window with its first option
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked).slice(0, 4).forEach(x => x.click());
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.pick = (id, v) => { const s = $(id); s.value = v; s.dispatchEvent(new Event('change')); };
    TT.syncs = 0; const o = window.syncFeatures; window.syncFeatures = (...a) => { TT.syncs++; return o(...a); };
    TT.src = s => S.trackers.filter(t => t.source === s).map(t => t.name);
    TT.saves = () => ABILS.filter(a => $(`save${a.toUpperCase()}`).checked);
  });
  const clicker = await ev(() => TT.answer());

  // ---------- the button ----------
  const btn = await ev(() => { const b = [...document.querySelectorAll('button')].find(x => /Re-sync/.test(x.textContent)); return { re: !!b, cls: b && b.className, inMore: !!b && !!b.closest('#moreMenu'), old: [...document.querySelectorAll('button')].some(x => /Sync Features/.test(x.textContent)) }; });
  ok(btn.re && btn.inMore && !btn.old, 'the big ⚡ Sync Features button is now Re-sync, under the header\'s More menu (UI-01)', btn);

  // ---------- picking species, background and class syncs by itself ----------
  await ev(() => { TT.pick('charRace', 'Human'); TT.pick('charBackground', 'Soldier'); });
  await settled(p);
  // arrowing through classes: only the last one syncs
  await ev(() => { TT.syncs = 0; ['Wizard', 'Rogue', 'Fighter'].forEach(c => TT.pick('charClass', c)); });
  await settled(p);
  let r = await ev(() => ({ syncs: TT.syncs, fighter: TT.src('Fighter'), wiz: TT.src('Wizard').length + TT.src('Rogue').length, saves: TT.saves(), hd: $('charHitDice').value, bgFeat: S.trackers.some(t => t.name === 'Feat: Savage Attacker'), log: [...document.querySelectorAll('.log-entry')].map(e => e.textContent).join('\n') }));
  ok(r.syncs === 1, 'three quick class changes sync once', r.syncs);
  ok(r.fighter.includes('Second Wind') && r.wiz === 0, 'the class that settled (Fighter) got its features, the passing ones none', r.fighter);
  ok(r.saves.join() === 'str,con' && r.hd === 'd10', 'Fighter saves and hit die applied', [r.saves, r.hd]);
  ok(r.bgFeat, 'background feat added without pressing a button');
  ok(!/Press ⚡ Sync Features/.test(r.log), 'the log no longer says to press ⚡ Sync Features');

  // ---------- hand edits survive a species change and a level-up ----------
  await ev(() => { $('saveDEX').checked = true; $('charHitDice').value = 'd12'; TT.pick('charRace', 'Dwarf'); });
  await settled(p);
  await ev(() => { $('charLevelNum').value = 2; handleLevelChange(); });
  await settled(p);
  r = await ev(() => ({ saves: TT.saves(), hd: $('charHitDice').value, human: TT.src('Human'), level: charLevel() }));
  ok(r.saves.includes('dex') && r.hd === 'd12', 'species change and level-up keep hand-edited saves and hit die', r);
  ok(r.human.length === 0, 'the old species\' trackers went', r.human);

  // ---------- switching class removes the old class ----------
  const before = await ev(() => { const t = S.trackers.find(x => x.name === 'Fighter Class Skills'); return { picks: t && t.desc, skills: Object.keys(S.skills).filter(k => S.skills[k]) }; });
  await ev(() => TT.pick('charClass', 'Wizard'));
  await settled(p);
  r = await ev(() => ({ fighter: TT.src('Fighter'), wiz: TT.src('Wizard'), saves: TT.saves(), hd: $('charHitDice').value, slots: S.spellSlots[1].max, skills: Object.keys(S.skills).filter(k => S.skills[k]), ab: $('spellAbility').value }));
  ok(r.fighter.length === 0 && r.wiz.length > 0, 'Fighter → Wizard: no Fighter trackers left, Wizard ones added', r);
  ok(r.saves.join() === 'int,wis' && r.hd === 'd6' && r.ab === 'int' && r.slots > 0, 'a new class resets saves, hit die, spellcasting and slots', r);
  const bgSkills = await ev(() => BACKGROUNDS.Soldier.skills);
  ok(bgSkills.every(k => r.skills.includes(k)), 'background skills stay', r.skills);
  const fighterOnly = before.skills.filter(k => !bgSkills.includes(k) && !r.skills.includes(k));
  ok(fighterOnly.length >= 1 || !before.picks, 'Fighter class skill picks went (Wizard asked again)', { before, after: r.skills });

  // ---------- caster → non-caster: slots go ----------
  await ev(() => TT.pick('charClass', 'Barbarian'));
  await settled(p);
  r = await ev(() => ({ slots: [1, 2, 3].map(l => S.spellSlots[l].max), wiz: TT.src('Wizard'), saves: TT.saves() }));
  ok(r.slots.every(x => x === 0) && r.wiz.length === 0 && r.saves.join() === 'str,con', 'Wizard → Barbarian: slots and Wizard trackers gone', r);

  // ---------- Unarmored Defense AC goes with its class ----------
  r = await ev(async () => {
    $('statDex').value = 14; $('statCon').value = 16; $('statWis').value = 12; $('charAC').value = 10; refreshSheet();
    await syncFeatures(); const barb = $('charAC').value;
    TT.pick('charClass', 'Monk'); await settled(); const monk = $('charAC').value;
    TT.pick('charClass', 'Fighter'); await settled(); const fighter = $('charAC').value;
    TT.pick('charClass', 'Barbarian'); await settled(); $('charAC').value = 18;   // armor typed by hand
    TT.pick('charClass', 'Rogue'); await settled(); const typed = $('charAC').value;
    TT.pick('charClass', 'Barbarian'); await settled();
    return { barb, monk, fighter, typed };
  });
  ok(r.barb === '15' && r.monk === '13' && r.fighter === '12' && r.typed === '18', 'Unarmored Defense AC: Barbarian 15 → Monk 13 → Fighter 12 (10 + DEX); a typed AC stays', r);

  // ---------- background switch ----------
  await ev(() => TT.pick('charBackground', 'Sage'));
  await settled(p);
  r = await ev(() => ({ soldier: TT.src('Soldier'), sageFeat: S.trackers.some(t => t.source === 'Sage'), skills: Object.keys(S.skills).filter(k => S.skills[k]), sage: BACKGROUNDS.Sage.skills, soldierSk: BACKGROUNDS.Soldier.skills }));
  ok(r.soldier.length === 0 && r.sageFeat, 'Soldier → Sage: the old feat card goes, the new one comes', r);
  ok(r.sage.every(k => r.skills.includes(k)), 'Sage skills added', r.skills);

  // ---------- multiclass keeps working ----------
  const mc = await ev(async () => {
    TT.pick('charClass', 'Fighter'); await settled();
    S.classLog = ['Fighter', 'Fighter', 'Fighter', 'Wizard', 'Wizard']; $('charLevelNum').value = 5; S.appliedLevel = 5;
    await syncFeatures(); await settled();
    const wiz = TT.src('Wizard').length;
    TT.pick('charRace', 'Elf'); await settled();
    return { wizBefore: wiz, wizAfter: TT.src('Wizard').length, fighter: TT.src('Fighter').length, line: MC.line(), saves: TT.saves() };
  });
  ok(mc.wizBefore > 0 && mc.wizAfter === mc.wizBefore && mc.fighter > 0, 'a Fighter/Wizard keeps both classes\' features through an auto-sync', mc);
  ok(mc.line === 'Fighter 3 / Wizard 2' && mc.saves.join() === 'str,con', 'class levels and first-class saves kept', mc);

  // ---------- ↻ Re-sync repairs ----------
  r = await ev(async () => { $('saveCHA').checked = true; await syncFeatures(); const kept = $('saveCHA').checked; await syncFeatures(true); return { kept, after: TT.saves() }; });
  ok(r.kept && r.after.join() === 'str,con', 'a plain sync keeps a hand-ticked save, ↻ Re-sync puts the class\'s back', r);

  // ---------- the creator does not sync twice ----------
  r = await ev(async () => { TT.syncs = 0; handleClassChange(); await syncFeatures(); await settled(); return TT.syncs; });
  ok(r === 1, 'a sync started right after a class change (the creator) covers the automatic one', r);

  // ---------- switching party member right after a change: the other member isn't synced ----------
  r = await ev(async () => { TT.syncs = 0; handleRaceChange(); const was = P.activeId; P.activeId = 'someone-else'; await settled(); P.activeId = was; return TT.syncs; });
  ok(r === 0, 'a pending auto-sync is dropped when another party member comes onto the sheet', r);

  await ev(id => clearInterval(id), clicker);
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
