const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 900 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const hasPack = await ev(()=>!!(SRDEngine.MODULES && SRDEngine.MODULES.skt));
  ok(hasPack, 'module and SKT pack load on the sheet');
  // a Free play campaign with the Nightstone scene pack, at Larv and Snokk's tower, saved as engine.html would
  await ev(()=>{ const g = SRDEngine.createGame({ seed: 't' }); g.dispatch({ type: 'loadModule' });
    const site = SRDEngine.scenePack(SRDEngine.MODULES.skt).sites.find(x => x.scenes.some(sc => sc.id === 'ch1.nightstone.towers'));
    g.dispatch({ type: 'useScenePack', module: 'skt', site: site.key }); g.dispatch({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.towers', force: true });
    localStorage.setItem('soloDndEngineGame', JSON.stringify(g.getState())); $('charName').value='Torva'; showTab('play'); renderPlay(); });
  await settled(p);
  const list = await ev(()=>Battle.campaignEncounters().map(e=>e.id));
  ok(list.includes('pack.skt.ns.gwerk') && list.includes('pack.skt.ns.larv-snokk'), 'lists the scene encounters: ' + list);
  ok(await ev(()=>!!$('btCampEnc') && !!$('btSurprise')), 'Play screen shows the campaign picker and the surprise choice');
  await ev(()=>Battle.loadEncounter('pack.skt.ns.larv-snokk'));
  const foes = await ev(()=>S.enemies.map(e=>`${e.name}:${e.hp}/${e.maxHp}:${e.ac}:${(e.attacks||[]).length}`));
  ok(foes.length===2 && foes.some(f=>f.startsWith('Larv')) && foes.some(f=>f.startsWith('Snokk')), 'Larv and Snokk on the sheet with stats: ' + foes);
  ok(await ev(()=>P.campaignEncounter==='pack.skt.ns.larv-snokk'), 'fight is tied to the encounter');
  // surprise: foes roll with disadvantage
  await ev(()=>{ $('btSurprise').value='foes'; Battle.start(); clearTimeout(autoTimer); });
  const log = await ev(()=>[...document.querySelectorAll('.log-entry')].map(e=>e.innerText).find(t=>/Combat starts/.test(t))||'');
  ok(/surprised/.test(log) && /d20\[\d+,\d+\] dis/.test(log), 'surprised foes roll Initiative with Disadvantage (both dice shown)');
  ok(await ev(()=>S.combat.surprise==='foes'), 'surprise recorded on the fight');
  // Larv flees, Snokk dies
  await ev(()=>{ const larv=S.enemies.find(e=>e.name==='Larv'); const snokk=S.enemies.find(e=>e.name==='Snokk'); SoloDM.leaveFight(larv,'fled'); snokk.hp=0; endCombat(); });
  const q = await ev(()=>JSON.parse(localStorage.getItem('soloDndSheetFights')||'[]'));
  ok(q.length===1 && q[0].report.encounter==='pack.skt.ns.larv-snokk', 'report names the encounter');
  // what engine.html does with it
  const status = await ev(()=>{ const g = SRDEngine.createGame({ state: JSON.parse(localStorage.getItem('soloDndEngineGame')) }); const n = SoloBridge.drain(g); return { n, st: g.getState().campaign.encounters['pack.skt.ns.larv-snokk'], gwerk: g.getState().campaign.encounters['pack.skt.ns.gwerk'] || null }; });
  ok(status.n===1 && status.st==='defeated' && !status.gwerk, 'campaign marks Larv and Snokk won (not Gwerk): ' + JSON.stringify(status));
  ok(await ev(()=>!P.campaignEncounter), 'tie cleared after the fight');
  console.log(errs.join('\n') || 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await b.close(); process.exit(fails ? 1 : 0);
})();
