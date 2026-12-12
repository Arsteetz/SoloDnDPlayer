// Scene packs, milestones and the solo flow bar (README "Solo play flow"). Run: node tests/scenepacks.test.js [app folder]
//   1. engine: milestone (log, journal, level up), scenePack sites and fights, useScenePack + Dungeon Oracle, a pack fight
//   2. Adventure page: ⭐ Milestone reached starts Free play; the classic panel is folded for Free play, open for a module
//   3. Adventure page: Run as dungeon, Next area, Leave; a pack fight goes to 🎲 Play with its foes
//   4. the sheet: each milestone is one story line in the adventure log, also after a reload
//   5. the solo flow bar: a check against a DC, a check that asks the oracle, oracle and scene rows log even with mirroring off
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const hasSkt = await ev(() => !!(SRDEngine.MODULES || {}).skt);

  // a hero on the sheet, for the Adventure page's + My party
  await ev(async () => {
    applyCharData({ version: 3, name: 'Bram', level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '30', maxHp: '30', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    S.weapons = [{ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; saveNow(); await settled();
  });

  // ---------- 1: engine ----------
  await p.goto(`file://${ROOT}/engine.html?packs=all`); await settled(p);
  let r = await ev(() => {
    const out = {}; const E = SRDEngine;
    const g = E.createGame({ seed: 'sp-1' });
    g.dispatch({ type: 'addCharacter', character: { name: 'Tara', level: 3, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 18, hp: 28, maxHp: 28, hitDice: { die: 10, max: 3, used: 0 }, attacks: [{ name: 'Longsword', toHit: 5, damage: '1d8+3', type: 'slashing' }] }, control: 'auto' });
    out.noCamp = g.dispatch({ type: 'milestone', text: 'x' }).ok;
    g.dispatch({ type: 'loadModule', module: 'sandbox' });
    out.empty = g.dispatch({ type: 'milestone', text: '  ' }).ok;
    g.dispatch({ type: 'milestone', text: 'Found the shrine' });
    g.dispatch({ type: 'milestone', text: 'Beat the ogre', levelUp: true });
    const ctx = g.context();
    out.log = ctx.milestoneLog.map(m => `${m.id}:${m.text}:${m.level}:${!!m.levelUp}`).join('|');
    out.level = [ctx.level, g.party()[0].level, g.party()[0].maxHp > 28, g.view().log.some(l => /advances from level 3 to 4/.test(l.text))];
    out.journal = (g.view().campaign.journal || []).filter(j => j.kind === 'milestone').map(j => j.text).join('|');
    if (E.MODULES.skt) {
      const sp = E.scenePack(E.MODULES.skt);
      out.sites = sp.sites.map(s => `${s.key}:${s.scenes.length}:${s.boss.join()}`).join('|');
      out.prefixed = sp.encounters.some(e => e.creatures.some(c => /^skt:/.test(c.ref)));
      const r1 = g.dispatch({ type: 'useScenePack', module: 'skt', site: 'dripping-caves', go: true });
      const c = g.view().campaign; const site = g.context().packSites[0];
      out.site = [r1.ok, site && site.areas.length, c.scene, site && site.areas.filter(a => a.visited).length, !!g.context().scene.id.match(/^pack\.skt\./)];
      out.again = g.dispatch({ type: 'useScenePack', module: 'skt', site: 'dripping-caves' }).ok;
      out.chapter = [c.chapter, g.view().log.some(l => /^📖 pack:/.test(l.text))];
      const seen = [];
      for (let k = 0; k < 9; k++) { const rr = g.dispatch({ type: 'soloNextArea', chapter: site.chapter }); if (!rr.ok) { seen.push('ERR ' + rr.error); break; } seen.push(g.view().campaign.scene); }
      out.boss = [seen[seen.length - 1], new Set(seen).size, g.context().packSites[0].areas.every(a => a.visited)];
      // no flags or quests come with a pack: its encounters have no conditions, its checks no scripted effects
      const sc = c.extraScenes.find(x => (x.encounters || []).length && (x.checks || []).length) || c.extraScenes[0];
      out.clean = JSON.stringify(sc).match(/"(when|onSuccess|onFailure|onDefeat|defeat|enterIf|setFlags|startQuests)"/) === null;
      const enc = sp.encounters.find(e => e.creatures.some(x => /^skt:/.test(x.ref)));
      g.dispatch({ type: 'goTo', scene: site.from, force: true });
      const r2 = g.dispatch({ type: 'startEncounter', pack: 'skt', encounter: enc.id, runAuto: false });
      const st = g.view(); const id = Object.keys(st.campaign.encounters).find(k => st.campaign.encounters[k] === 'active');
      out.fight = [r2.ok, st.combat.active, /^adhoc\./.test(id), st.campaign.adhoc[id].packRef === `skt:${enc.id}`, Object.values(st.creatures).some(x => x.side === 'enemy' && /^skt:/.test(x.monster))];
    }
    return out;
  });
  ok(r.noCamp === false && r.empty === false, 'a milestone needs a campaign and a text', r);
  ok(r.log === 'ms1:Found the shrine:3:false|ms2:Beat the ogre:4:true', 'milestones are kept with what, the level and whether the party levelled', r.log);
  ok(r.level.join() === '4,4,true,true', 'Level up takes the level-3 party to level 4 (Max HP up, the log says from 3)', r.level);
  ok(/Milestone: Found the shrine/.test(r.journal) && /Reached level 4: Beat the ogre/.test(r.journal), 'both go to the campaign journal', r.journal);
  if (hasSkt) {
    ok(/nightstone:15:/.test(r.sites) && /dripping-caves:10:ch1\.caves\.hark/.test(r.sites) && r.prefixed, "a module's places with several areas are sites; the boss area is found; bestiary foes keep their module", r.sites);
    ok(r.site[0] && r.site[1] === 10 && r.site[2] === 'pack.skt.ch1.caves.approach' && r.site[3] === 1 && r.site[4], 'Run as dungeon adds the ten areas and goes to the first', r.site);
    ok(r.again === false, 'a site is added once per campaign');
    ok(r.chapter[0] === null && r.chapter[1] === false, 'going into a pack area does not change the campaign\'s chapter (no chapter event, no journal fold)', r.chapter);
    ok(r.boss[0] === 'pack.skt.ch1.caves.hark' && r.boss[1] === 9 && r.boss[2], 'Next area visits every area once, the boss area last', r.boss);
    ok(r.clean, 'pack areas carry no scripted conditions or effects');
    ok(r.fight.every(Boolean), 'a pack fight is an improvised encounter in the campaign, with the module monster', r.fight);
  } else console.log('SKIP the Storm King\'s Thunder pack is not in this copy');

  // ---------- 2: ⭐ Milestone reached on the Adventure page ----------
  r = await ev(async () => {
    const out = {};
    out.before = [!!game.view().campaign, !!document.getElementById('msText'), !!document.querySelector('.adv-again')];
    addMyCharacter();
    document.getElementById('msText').value = 'Saved the miller'; milestoneReached(); await settled();
    const c = game.view().campaign;
    out.after = [c && c.module, (c.milestoneLog || []).length, document.getElementById('msText').value, /Saved the miller/.test(document.getElementById('advPane').textContent)];
    const det = document.querySelector('.adv-again'); out.classic = [!!det, det && det.open, !!document.getElementById('modPick'), !/Scripted campaign|Quests|Clues/.test(document.getElementById('advPane').textContent)];
    document.getElementById('msText').value = 'Cleared the crypt'; document.getElementById('msLevel').checked = true; milestoneReached(); await settled();
    out.level = [game.context().level, game.view().campaign.milestoneLog.map(m => m.level).join()];
    out.pub = (JSON.parse(localStorage.getItem('soloDndCampaignParty') || '{}').milestones || []).map(m => m.text).join('|');
    return out;
  });
  ok(r.before.join() === 'false,true,false', 'before a campaign: the milestone box shows, no Start over panel', r.before);
  ok(r.after.join() === 'sandbox,1,,true', 'the first milestone starts Free play, is listed and clears the box', r.after);
  ok(r.classic.join() === 'true,false,true,true', 'in Free play a folded 🔁 Start over panel is there; no scripted campaign panel, quests or clues', r.classic);
  ok(r.level[0] === 4 && r.level[1] === '3,4', 'Level up with a milestone takes the level-3 party to level 4', r.level);
  ok(r.pub === 'Saved the miller|Cleared the crypt', 'the milestones are published for the sheet', r.pub);

  // ---------- 3: scene packs on the Adventure page ----------
  if (hasSkt) {
    r = await ev(async () => {
      const out = {}; window.__went = []; fightOnPlay.go = u => { __went.push(u); };
      const pane = () => document.getElementById('advPane');
      out.packs = [!!document.getElementById('packPick'), [...pane().querySelectorAll('button')].filter(x => /Run as dungeon/.test(x.textContent)).length];
      out.closedFights = [...pane().querySelectorAll('button')].filter(x => /^(Fight|Ambush)$/.test(x.textContent.trim())).length;
      packDungeon('skt', 'dripping-caves'); await settled();
      out.here = [game.view().campaign.scene, /Dripping Caves/.test(pane().querySelector('.adv-scene').textContent), [...pane().querySelectorAll('.adv-scene button')].map(x => x.textContent.trim()).join('|')];
      out.noGo = /🧭 Go/.test(pane().textContent);
      [...pane().querySelectorAll('.adv-scene button')].find(x => /Next area/.test(x.textContent)).click(); await settled();
      out.next = game.view().campaign.scene;
      [...pane().querySelectorAll('.adv-scene button')].find(x => /Leave/.test(x.textContent)).click(); await settled();
      out.left = game.view().campaign.scene;
      // the fights list opens on demand; Ambush hands the fight to Play
      const det = pane().querySelector('.adv-pack-fights'); det.open = true; await new Promise(r => setTimeout(r, 50)); await settled();
      const rows = [...pane().querySelectorAll('.adv-pack-list .adv-row')]; out.rows = rows.length;
      const kella = rows.find(x => /Kella/.test(x.textContent));
      [...kella.querySelectorAll('button')].find(x => x.textContent.trim() === 'Ambush').click(); await settled();
      const req = JSON.parse(localStorage.getItem('soloDndFightRequest') || 'null');
      out.req = [req && /^adhoc\./.test(req.encounter), req && req.surprise, __went.join(), localStorage.getItem('soloDndTab')];
      return out;
    });
    ok(r.packs[0] && r.packs[1] === 3, 'the scene packs box lists the module\'s three sites', r.packs);
    ok(r.closedFights === 0, 'folded, the fights list draws no buttons (the scene\'s own Fight/Ambush stay the only ones)', r.closedFights);
    ok(r.here[0] === 'pack.skt.ch1.caves.approach' && r.here[1] && /Next area/.test(r.here[2]) && /Leave/.test(r.here[2]), 'Run as dungeon: Where you are shows the first area with Next area and Leave', r.here);
    ok(!r.noGo, 'a pack area has no empty Go row');
    ok(/^pack\.skt\.ch1\.caves\./.test(r.next) && r.next !== 'pack.skt.ch1.caves.approach' && r.left === 'start', 'Next area goes in, Leave goes back to where you were', [r.next, r.left]);
    ok(r.rows >= 20, 'opened, the fights list has the module\'s fights', r.rows);
    ok(r.req.join() === 'true,foes,index.html,play', 'Ambush on a pack fight hands it to Play with the foes surprised', r.req);
    await p.goto(`file://${ROOT}/index.html?packs=all`); await settled(p);
    r = await ev(() => [S.combat.active, S.enemies.filter(e => e.hp > 0).map(e => e.name).join(), localStorage.getItem('soloDndFightRequest')]);
    ok(r[0] === true && /Kella/.test(r[1]) && r[2] === null, 'Play opens with Kella loaded and Initiative rolled', r);
    await ev(async () => { S.enemies.forEach(e => { e.hp = 0; }); endCombat(); saveNow(); await settled(); });
  } else await p.goto(`file://${ROOT}/index.html?packs=all`);
  await settled(p);

  // ---------- 4: milestones in the sheet's log ----------
  r = await ev(async () => {
    const lines = () => [...document.querySelectorAll('#log .log-entry')].filter(x => /Milestone:/.test(x.textContent));
    if (window.CampaignSync) CampaignSync.sync('test'); await settled();
    return { n: lines().length, kinds: lines().map(x => x.dataset.kind).join(), text: lines().map(x => x.textContent).join(' | '), seen: (P.milestonesLogged || []).length };
  });
  ok(r.n === 2 && r.kinds === 'story,story' && /Saved the miller/.test(r.text) && /Cleared the crypt \(the party reaches level 4\)/.test(r.text) && r.seen === 2, 'each milestone is one ⭐ story line in the adventure log', r);
  await p.reload(); await settled(p);
  r = await ev(async () => { if (window.CampaignSync) CampaignSync.sync('again'); await settled(); return [...document.querySelectorAll('#log .log-entry')].filter(x => /Milestone:/.test(x.textContent)).length; });
  ok(r === 2, 'after a reload they are not logged again', r);

  // ---------- 5: the solo flow bar ----------
  r = await ev(async () => {
    const out = {}; const mark = () => $('log').children.length; const since = m => [...$('log').children].slice(m).map(x => x.textContent);
    out.bar = [!!document.querySelector('#soloFlow .solo-flow'), document.querySelectorAll('#sfActs button').length, !!document.getElementById('sfQ')];
    const r0 = Math.random;
    SoloFlow.dc(15); Math.random = () => 0.99; let m = mark(); SoloFlow.act(0); Math.random = r0;
    out.pass = since(m);
    Math.random = () => 0; m = mark(); SoloFlow.act(2); Math.random = r0;
    out.fail = since(m);
    // the oracle decides: no DC, the total sets the odds
    SoloFlow.dc('oracle'); m = mark(); SoloFlow.act(1); out.oracle = since(m);
    // results go to the log even when the drawer's mirroring is off
    const ui = JSON.parse(localStorage.getItem('soloDndSoloUi') || '{}');
    m = mark(); document.getElementById('sfQ').value = 'Is the door locked?'; SoloFlow.ask(); SoloFlow.solo('scene'); SoloFlow.solo('kw'); out.ask = since(m);
    out.cleared = document.getElementById('sfQ').value;
    SoloFlow.dc(15); out.kept = JSON.parse(localStorage.getItem('soloDndFlowUi') || '{}').dc; void ui;
    await settled(); return out;
  });
  ok(r.bar.join() === 'true,9,true', 'the bar shows the Ask, Scene and Act rows (nine actions)', r.bar);
  ok(r.pass.length === 2 && /Perception Check/.test(r.pass[0]) && /Bram: Look around \(Perception\) vs DC 15: ✅ Success/.test(r.pass[1]), 'a high roll: the check and a Success line naming who and what', r.pass);
  ok(r.fail.some(x => /Bram: Sneak \(Stealth\) vs DC 15: ❌ Failure/.test(x)), 'a low roll: a Failure line', r.fail);
  ok(r.oracle.length === 2 && /Investigation Check/.test(r.oracle[0]) && /🔮 Bram: Search \(Investigation \d+\)\. Does it turn something up\?: (Yes|No|Maybe)/.test(r.oracle[1]), 'with 🔮 Oracle the total sets the odds and the oracle answers', r.oracle);
  ok(r.ask.some(x => /🔮 Is the door locked\?: (Yes|No|Maybe)/.test(x)) && r.ask.some(x => /🎬 New scene/.test(x)) && r.ask.some(x => /🗝️ Keywords/.test(x)) && r.cleared === '', 'Ask, New scene and Keywords each write their result to the log', r.ask);
  ok(r.kept === 15, 'the DC picked is remembered', r.kept);
  r = await ev(async () => {
    // mirroring off in the drawer: the bar still logs
    const ui = JSON.parse(localStorage.getItem('soloDndSoloUi') || '{}'); ui.mirror = false; localStorage.setItem('soloDndSoloUi', JSON.stringify(ui));
    return true;
  });
  await p.reload(); await settled(p);
  r = await ev(async () => { const m = $('log').children.length; SoloFlow.solo('event'); const a = [...$('log').children].slice(m).length; SoloDM.solo.randomEvent({}); const b = [...$('log').children].slice(m).length; await settled(); return [a, b]; });
  ok(r[0] >= 1 && r[1] === r[0], 'with Write to the Adventure Log off, the bar still logs (the drawer itself does not)', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
