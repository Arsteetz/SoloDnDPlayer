// Movement features and the map: feature speed, Dash/Disengage from features, Slow, Push, teleports, free moves.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => { errs.push('DIALOG '+d.message().slice(0,60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  const answer = async () => { for (let i=0;i<12;i++){ await settled(p); const open = await ev(()=>$('modalOverlay').style.display==='flex'); if(!open) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  const logs = (n=4) => ev(n=>[...document.querySelectorAll('.log-entry')].slice(-n).map(e=>e.innerText.replace(/\n/g,' | ')).join('\n'), n);
  // Barbarian 5: Fast Movement +10 ft
  await ev(() => { $('charName').value='Brakka'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[16,14,14,8,10,10][i]); $('charClass').value='Barbarian'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(); await s;
  s = ev(()=>{ $('charLevelNum').value=5; return handleLevelChange(); }); await answer(); await s; await settled(p);
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); S.weapons = [{ id: 901, name: 'Warhammer', ability: 'str', dmgDice: '1d8', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }]; $('charHP').value = $('charMaxHP').value; hpChanged(true);
    if (!S.spells.some(x=>x.name==='Misty Step')) S.spells.push({ id: 811, name: 'Misty Step', level: '2', prepared: true }); S.spellSlots[2] = { max: 2, used: 0 }; });
  await ev(() => { $('newEnemyName').value='Ogre'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); S.enemies.forEach(e=>{ e.hp=e.maxHp=500; }); startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); });
  await settled(p);
  const sheetSpeed = await ev(()=>parseInt($('charSpeed').value)||30), fxSpeed = await ev(()=>FX.speed());
  const budget = await ev(()=>Battle.moveLeft());
  ok(budget === fxSpeed && fxSpeed >= 40, `movement budget uses feature speed (sheet ${sheetSpeed}, with Fast Movement ${fxSpeed})`, budget);
  // a feature Dash and Disengage
  await ev(()=>Battle.featureMove('dash', 'Cunning Action'));
  ok(await ev(()=>Battle.moveLeft()) === fxSpeed * 2, 'a feature Dash doubles the movement budget');
  await ev(()=>Battle.featureMove('disengage', 'Cunning Action'));
  ok(await ev(()=>Battle.turn().disengaged === true), 'a feature Disengage stops Opportunity Attack warnings');
  await ev(()=>{ const t = Battle.turn(); t.dashes = 0; t.disengaged = false; t.move = 0; });
  // map on, known squares
  const oid = await ev(()=>S.enemies[0].id);
  await ev(()=>BattleMap.toggle()); await settled(p);
  await ev((o)=>{ const st = BattleMap.state(); st.tokens['pc-1'] = {x:5,y:5}; st.tokens['e:'+o] = {x:6,y:5}; BattleMap.update(); Battle.render(); }, oid); await settled(p);
  // Push: forced movement on the grid
  await ev((o)=>Range.push(S.enemies.find(e=>e.id===o), 10), oid); await settled(p);
  ok(await ev((o)=>BattleMap.feet(S.enemies.find(e=>e.id===o), 'pc-1'), oid) === 15, 'Push moves the foe token 10 ft away', await logs(1));
  // Slow: -10 ft foe speed
  const sp = await ev((o)=>{ const e = S.enemies.find(x=>x.id===o); e.fxEffects = [{ name: 'Slowed', mods: { speedPenalty: 10 } }]; e.attacks = [{ name: 'Club', kind: 'melee', toHit: 6, reach: 5, damage: [{ dice: '2d8+4', type: 'bludgeoning' }] }]; const st = BattleMap.state(); st.tokens['e:'+o] = {x:13,y:5}; BattleMap.update(); S.combat.round++; S.combat.turn = S.combat.order.findIndex(q=>q.id===o); enemyAttack(o, 0, 'pc-1'); return [...document.querySelectorAll('.log-entry')].slice(-2).map(x=>x.innerText).join(' // '); }, oid);
  ok(/Dashes 35 ft/.test(sp), 'a Slowed ogre (40 ft speed, now 30) needs to Dash to cover 35 ft', sp);
  // Misty Step: the next drag is a teleport, free, up to 30 ft
  await ev(()=>{ S.combat.turn = S.combat.order.findIndex(q=>q.id==='pc-1'); P.battleTurns = {}; Battle.turn().move = 999; Battle.render(); }); await settled(p);   // no movement left at all
  const mid = await ev(()=>S.spells.find(x=>x.name==='Misty Step').id);
  await ev((id)=>castSpell(id), mid); await settled(p);
  ok(await ev(()=>!!BattleMap.free() && BattleMap.free().ft === 30), 'casting Misty Step arms a 30 ft teleport', await logs(1));
  const tooFar = await ev(()=>{ const q = BattleMap.state().tokens['pc-1']; return BattleMap.drop('pc-1', q.x, q.y + 7); });
  ok(!tooFar && /reaches 30 ft/.test(await logs(1)), 'a 35 ft teleport is refused');
  const okTp = await ev(()=>{ const q = BattleMap.state().tokens['pc-1']; return BattleMap.drop('pc-1', q.x, q.y + 6); });
  ok(okTp && await ev(()=>Battle.turn().move === 999 && !BattleMap.free()), 'a 30 ft teleport works with no movement left and uses none', await logs(1));
  ok(!/provokes/.test(await logs(2)), 'teleporting provokes no Opportunity Attack warning');
  // generic free move button (pushes, other teleports)
  await ev(()=>BattleMap.toggleFree()); await settled(p);
  ok(await ev(()=>/drag a token/.test(document.querySelector('.bm-head').innerText)), 'Free move button shows it is armed');
  const fm = await ev(()=>{ const q = BattleMap.state().tokens['pc-1']; return BattleMap.drop('pc-1', q.x + 12, q.y); });
  ok(fm && await ev(()=>Battle.turn().move === 999), 'Free move: any distance, no movement used');
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
