// Grid battle map: picture upload, grid size, tokens, drag, distances feeding the range rules.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), os = require('os');
const ROOT = process.argv[2] || path.join(__dirname, '..');   // the SoloPlay folder, wherever it is
const TMP = f => path.join(os.tmpdir(), `soloplay-${process.pid}-${f}`);                   // scratch files and screenshots
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => { errs.push('DIALOG '+d.message().slice(0,60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  // the Battle view and the map draw on animation frames, and pictures load async: wait for what is checked (up to 10 s), not a fixed time
  const until = (f, a) => p.waitForFunction(f, { timeout: 10000 }, a).then(() => true, () => false);
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  const answer = async (until) => { let done = false; if (until) until.then(() => { done = true; }, () => { done = true; });   // answer prompts until the sync ends
    for (let i=0; until ? !done && i < 600 : i < 10; i++){ await settled(p); const open = await ev(()=>$('modalOverlay').style.display==='flex'); if(!open) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  const logs = (n=4) => ev(n=>[...document.querySelectorAll('.log-entry')].slice(-n).map(e=>e.innerText.replace(/\n/g,' | ')).join('\n'), n);
  await ev(() => { $('charName').value='Brakka'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[16,14,14,8,10,10][i]); $('charClass').value='Fighter'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(s); await s;
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=2; addEnemy(); $('newEnemyName').value='Ogre'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); S.enemies.forEach(e=>{ e.hp=e.maxHp=300; e.attacks = e.attacks.filter(a=>a.kind!=='ranged'); }); });
  await ev(() => { S.weapons = [{ id: 901, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; $('charHP').value=500; hpChanged(true); });
  await ev(() => { startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); });
  await until(()=>!!document.querySelector('.bt-top-btns button[onclick="BattleMap.toggle()"]'));
  ok(await ev(()=>!!document.querySelector('.bt-top-btns button[onclick="BattleMap.toggle()"]')), 'Map button in the battle bar');
  await ev(()=>BattleMap.toggle()); await until(()=>document.querySelectorAll('.bm-tok').length===4 && !!document.querySelector('.bt-card .bt-dist'));
  ok(await ev(()=>document.querySelectorAll('.bm-tok').length===4), 'four tokens on the grid (1 hero, 2 goblins, 1 ogre)', await ev(()=>document.querySelectorAll('.bm-tok').length));
  const ogre = await ev(()=>S.enemies.find(e=>/Ogre/.test(e.name)).id);
  ok(await ev((id)=>{ const t = document.querySelector(`.bm-tok[data-key="e:${id}"]`); return t.offsetWidth === 2*t.parentNode.querySelector('.bm-tok.pc').offsetWidth; }, ogre), 'the Large ogre covers 2x2 squares');
  ok(await ev(()=>S.enemies.every(e=>BattleMap.feet(e, P.activeId) === 30)), 'foes placed 30 ft away, as their cards said', await ev(()=>S.enemies.map(e=>BattleMap.feet(e,P.activeId)).join(',')));
  ok(await ev(()=>/map/.test(document.querySelector('.bt-card .bt-dist').textContent)), 'cards show the map distance');
  // put tokens in known squares
  const [g1, g2] = await ev(()=>S.enemies.filter(e=>/Goblin/.test(e.name)).map(e=>e.id));
  await ev(([g1,g2,o])=>{ const st = BattleMap.state(); st.tokens['pc-1']={x:2,y:5}; st.tokens['e:'+g1]={x:5,y:5}; st.tokens['e:'+g2]={x:3,y:6}; st.tokens['e:'+o]={x:10,y:2}; BattleMap.update(); }, [g1,g2,ogre]);
  ok(await ev((g)=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g2) === 5, 'diagonal neighbour is 5 ft');
  ok(await ev((g)=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1) === 15, 'three squares over is 15 ft');
  ok(await ev((o)=>BattleMap.feet(S.enemies.find(e=>e.id===o), 'pc-1'), ogre) === 40, 'distance to the near edge of a Large creature (8 squares)', await ev((o)=>BattleMap.feet(S.enemies.find(e=>e.id===o), 'pc-1'), ogre));
  ok(await ev((g)=>Range.dist(S.enemies.find(e=>e.id===g)), g1) === 15, 'range rules read the map');
  // attack goblin 1 at 15 ft: walk 10 ft on the grid, leaving goblin 2's reach -> warning
  await ev(()=>Battle.arm('weapon', 901)); await ev((g)=>Battle.fire(g), g1); await until(()=>/moves 10 ft toward/.test($('log').textContent)); await settled(p);
  const l1 = await logs(6);
  ok(await ev((g)=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1) === 5 && /moves 10 ft toward/.test(l1), 'walked 10 ft on the grid then attacked', l1.split('\n').find(x=>/moves/.test(x)));
  ok(/Opportunity Attack/.test(l1) || await ev((g)=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g2) <= 5, 'Opportunity Attack warning when leaving a reach (or still next to it)');
  ok(await ev(()=>S.turnUse.move===10), 'movement spent 10', await ev(()=>S.turnUse.move));
  // drag own token: 15 ft OK, beyond movement refused
  const pos0 = await ev(()=>JSON.stringify(BattleMap.state().tokens['pc-1']));
  const r1 = await ev(()=>{ const p = BattleMap.state().tokens['pc-1']; return BattleMap.drop('pc-1', p.x, p.y + 4); });
  ok(r1 && await ev(()=>S.turnUse.move===30), 'dragging 20 ft spends movement', await ev(()=>S.turnUse.move));
  const r2 = await ev(()=>{ const p = BattleMap.state().tokens['pc-1']; return BattleMap.drop('pc-1', p.x, p.y + 1); });
  ok(!r2 && /Not enough movement/.test(await logs(1)), 'no movement left: drag refused');
  // real mouse drag of a foe token (DM move, free)
  await ev(()=>BattleMap.update()); await settled(p); await until((g)=>!!document.querySelector(`.bm-tok[data-key="e:${g}"]`), g1);
  await ev(g=>{ const t = document.querySelector(`.bm-tok[data-key="e:${g}"]`), sc = t.closest('.bm-scroll'); sc.scrollTop = Math.max(0, t.offsetTop - sc.clientHeight / 2); sc.scrollLeft = 0; }, g1);   // the grid scrolls inside the stage: bring the token into view
  const box = await (await p.$(`.bm-tok[data-key="e:${g1}"]`)).boundingBox(); const cell = await ev(()=>BattleMap.state().cell*BattleMap.state().zoom);
  await p.mouse.move(box.x+box.width/2, box.y+box.height/2); await p.mouse.down(); await p.mouse.move(box.x+box.width/2+cell*3, box.y+box.height/2, { steps: 6 }); await p.mouse.up(); await settled(p);
  const g1p = await ev((g)=>JSON.stringify(BattleMap.state().tokens['e:'+g]), g1);
  ok(/"x":8/.test(g1p), 'dragging a foe token with the mouse moves it 3 squares', g1p);
  // foe turn on the map: goblin 1 walks to the hero and attacks
  await ev((g)=>{ S.combat.round++; S.combat.turn = S.combat.order.findIndex(o=>o.id===g); }, g1);
  const before = await ev((g)=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1);
  await ev((g)=>{ const e = S.enemies.find(x=>x.id===g); enemyAttack(g, 0, 'pc-1'); }, g1); await until(()=>/closer/.test($('log').textContent)); await settled(p);
  const after = await ev((g)=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1);
  const l2 = await logs(6);
  ok(after === 5 && /closer/.test(l2), `foe token walked on the grid (${before} -> ${after} ft)`, l2.split('\n').find(x=>/closer/.test(x)));
  // picture upload via the file input
  const png = await ev(()=>{ const c = document.createElement('canvas'); c.width=600; c.height=400; const g=c.getContext('2d'); g.fillStyle='#565'; g.fillRect(0,0,600,400); return c.toDataURL('image/png'); });
  require('fs').writeFileSync(TMP('map_test.png'), Buffer.from(png.split(',')[1], 'base64'));
  await ev(()=>BattleMap.toggleSettings()); await until(()=>!!document.querySelector('.bm-settings input[type=file]'));
  const inp = await p.$('.bm-settings input[type=file]'); await inp.uploadFile(TMP('map_test.png')); await until(()=>/url\(/.test($('bmBoard').style.backgroundImage) && BattleMap.state().cols===12);
  ok(await ev(()=>/url\(/.test($('bmBoard').style.backgroundImage)), 'uploaded picture shows under the grid');
  ok(await ev(()=>BattleMap.state().cols===12 && BattleMap.state().rows===8), 'grid fits the picture at 50 px squares (12 x 8)', await ev(()=>BattleMap.state().cols+'x'+BattleMap.state().rows));
  await ev(()=>BattleMap.set('across', 20)); 
  ok(await ev(()=>BattleMap.state().cell===30 && BattleMap.state().rows===13), '"squares across" sets the square size (20 across -> 30 px)', await ev(()=>BattleMap.state().cell+' '+BattleMap.state().rows));
  await p.screenshot({ path: TMP('map1.png') });
  // persists after reload (picture from IndexedDB, tokens from localStorage)
  await ev(()=>saveData()); await p.reload(); await settled(p); await until(()=>BattleMap.on() && BattleMap.state().hasImg && !!document.querySelector('#bmBoard') && /url\(/.test($('bmBoard').style.backgroundImage));
  ok(await ev(()=>BattleMap.on() && BattleMap.state().hasImg), 'map settings kept after reload');
  ok(await ev(()=>!!document.querySelector('#bmBoard') && /url\(/.test($('bmBoard').style.backgroundImage)), 'picture restored after reload');
  // turning the map off returns to card distances
  await ev(()=>BattleMap.toggle()); await until(()=>!document.querySelector('.bm') && !!document.querySelector('.bt-dist input'));
  ok(await ev(()=>!document.querySelector('.bm') && !!document.querySelector('.bt-dist input')), 'map off: cards edit distances again');
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
