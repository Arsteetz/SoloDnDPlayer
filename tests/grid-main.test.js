// The grid as the main battle view (Product Definition, Grid): shown by default and leading the stage, arrow keys move the
// active character's token, and the squares the armed attack or spell reaches are shaded. ✕ still hides it for a gridless fight.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');   // the SoloPlay folder, wherever it is
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b, { grid: true }); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => { errs.push('DIALOG '+d.message().slice(0,60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 950 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  const answer = async () => { for (let i=0;i<10;i++){ await settled(p); const open = await ev(()=>$('modalOverlay').style.display==='flex'); if(!open) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  const tok = () => ev(()=>JSON.stringify(BattleMap.state().tokens['pc-1']));
  const key = async k => { await ev(()=>{ if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }); await p.keyboard.press(k); await settled(p); };

  ok(await ev(()=>!BattleMap.on() && BattleMap.all().on === true && !BattleMap.all().explore && BattleMap.all().gridMain === true && !document.querySelector('#playMapSlot .bm')), 'a new player: the grid is on for fights, and the Play screen starts with the map hidden');
  await ev(() => { $('charName').value='Brakka'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[16,14,14,8,10,10][i]); $('charClass').value='Fighter'; handleClassChange(); });
  const s = ev(()=>syncFeatures()); await answer(); await s;
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); S.enemies.forEach(e=>{ e.hp = e.maxHp = 300; }); });
  await ev(() => { S.weapons = [{ id: 901, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 902, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }, { id: 903, name: 'Javelin', ability: 'str', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'melee' }]; });
  await ev(() => { showTab('play'); startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); Battle.render(); });
  await settled(p);

  // ---- main view ----
  ok(await ev(()=>!!document.querySelector('#btMapSlot .bm') && document.querySelectorAll('#btMapSlot .bm-tok').length === 2), 'the fight opens on the grid with both tokens');
  ok(await ev(()=>$('btStage').classList.contains('map-main')), 'the grid leads the stage (map-main)');
  const mh = await ev(()=>getComputedStyle(document.querySelector('#btMapSlot .bm-scroll')).maxHeight);
  ok(mh === 'none' && await ev(()=>{ const s = document.querySelector('#btMapSlot .bm-scroll').getBoundingClientRect(), st = $('btStage').getBoundingClientRect(); return s.bottom <= st.bottom && s.height >= 250; }), 'the grid fills the middle of the screen, inside it (no fixed cap, no second scrollbar)', mh);
  const avg = await ev(()=>{ const c = document.querySelector('#btTop .bt-avgdmg input'); if (!c) return 'no box'; const was = c.checked; c.click(); return [was, P.avgDamage]; });
  await settled(p);
  ok(typeof setAvgDamage !== 'function' || (JSON.stringify(avg) === '[false,true]' && await ev(()=>document.querySelector('#btTop .bt-avgdmg input').checked)), 'the Battle view top bar has the 📊 Average damage switch, and it shows the setting', JSON.stringify(avg));
  await ev(()=>{ setAvgDamage(false); Battle.render(); }); await settled(p);
  ok(await ev(()=>/arrow keys/.test(document.querySelector('#btMapSlot .bm-head').innerText)), 'the map header mentions the arrow keys');
  ok(await ev(()=>Range.dist(S.enemies[0]) === BattleMap.feet(S.enemies[0], 'pc-1')), 'distances come from the grid');

  // ---- arrow keys ----
  const t0 = JSON.parse(await tok());
  await key('ArrowRight');
  let t1 = JSON.parse(await tok());
  ok(t1.x === t0.x + 1 && t1.y === t0.y, 'ArrowRight moves the token one square right', JSON.stringify([t0, t1]));
  ok(await ev(()=>Battle.turn().move === 5), 'on your turn it spends 5 ft of movement', await ev(()=>Battle.turn().move));
  ok(/moves 5 ft/.test(await ev(()=>[...document.querySelectorAll('.log-entry')].slice(-1)[0].innerText)), 'the move is logged');
  await key('Home');
  const t2 = JSON.parse(await tok());
  ok(t2.x === t1.x - 1 && t2.y === t1.y - 1 && await ev(()=>Battle.turn().move === 10), 'Home (number pad 7) moves diagonally up-left for 5 ft', JSON.stringify(t2));
  await key('ArrowDown');
  ok(JSON.parse(await tok()).y === t2.y + 1, 'ArrowDown moves down');
  await ev(()=>$('btHpDelta').focus()); const t3 = await tok(); await p.keyboard.press('ArrowLeft'); await settled(p);
  ok(await tok() === t3, 'typing in a box: the arrow keys stay with the box');
  await ev(()=>document.querySelector('#btBottom button').focus()); await p.keyboard.press('ArrowUp'); await settled(p);
  ok(JSON.parse(await tok()).y === JSON.parse(t3).y - 1, 'after clicking a button the arrow keys still move the token');
  await ev(()=>{ Battle.help = true; Battle.render(); }); await settled(p);
  ok(await ev(()=>/Arrow keys/.test($('btHelp').innerText)), 'the keyboard help lists the arrow keys');
  await ev(()=>{ Battle.help = false; Battle.render(); }); await settled(p);
  await ev(()=>{ Battle.turn().move = Battle.moveLeft() + Battle.turn().move; }); const t4 = await tok(); await key('ArrowLeft');
  ok(await tok() === t4 && /Not enough movement/.test(await ev(()=>[...document.querySelectorAll('.log-entry')].slice(-1)[0].innerText)), 'with no movement left the step is refused');
  await ev(()=>{ Battle.turn().move = 0; });
  const edge = await ev(()=>{ const q = BattleMap.state().tokens['pc-1']; q.x = 0; return BattleMap.step(-1, 0); });
  ok(edge === false, 'no step off the edge of the map');

  // ---- squares in range ----
  ok(await ev(()=>!document.querySelector('#bmRange i')), 'nothing shaded with no action picked');
  const cell = await ev(()=>BattleMap.state().cell * BattleMap.state().zoom);
  await ev(()=>{ const q = BattleMap.state().tokens['pc-1']; q.x = 10; q.y = 8; Battle.arm('weapon', 901); }); await settled(p);
  const sw = await ev(()=>[...document.querySelectorAll('#bmRange i')].map(i=>[i.className, i.offsetWidth, i.offsetHeight, i.offsetLeft, i.offsetTop]));
  ok(sw.length === 1 && sw[0][0] === 'rg-normal' && sw[0][1] === 3 * cell && sw[0][2] === 3 * cell && sw[0][3] === 9 * cell && sw[0][4] === 7 * cell, 'Longsword: the 8 squares around the token (5 ft reach)', JSON.stringify(sw));
  await ev(()=>Battle.arm('weapon', 903)); await settled(p);
  const jv = await ev(()=>[...document.querySelectorAll('#bmRange i')].map(i=>[i.className, i.offsetWidth / (BattleMap.state().cell * BattleMap.state().zoom), i.offsetHeight / (BattleMap.state().cell * BattleMap.state().zoom)]));
  ok(jv.length === 2 && jv[0][0] === 'rg-long' && jv[1][0] === 'rg-normal' && jv[1][1] === 13 && jv[1][2] === 13 && jv[0][1] === 30 && jv[0][2] === 20, 'Javelin: thrown 30 ft shaded, out to 120 ft fainter (clipped to the 30 x 20 map)', JSON.stringify(jv));
  await ev(()=>Battle.arm('weapon', 902)); await settled(p);
  ok(await ev(()=>document.querySelectorAll('#bmRange i').length === 2), 'Longbow: normal and long range');
  ok(await ev(()=>JSON.stringify(BattleMap.reachOf({ kind: 'spellAtk' }))) === '{"normal":120,"long":120}', 'a spell attack reaches 120 ft, as the cards say');
  ok(await ev(()=>{ S.spells.push({ id: 7001, name: 'Shocking Grasp', level: 0 }); S.spells.push({ id: 7002, name: 'Bless', level: 1 }); const a = BattleMap.reachOf({ kind: 'spell', id: 7001 }), c = BattleMap.reachOf({ kind: 'spell', id: 7002 }); S.spells.splice(-2); return a.normal === 5 && c.normal === 30; }), 'spells: touch 5 ft, Bless 30 ft');
  await key('Escape');
  ok(await ev(()=>!Battle.armed && !document.querySelector('#bmRange i')), 'Esc puts the action away and the shading goes');
  await ev(()=>Battle.arm('weapon', 901)); await settled(p);
  const before = await ev(()=>document.querySelector('#bmRange i').offsetLeft); await key('ArrowRight');
  ok(await ev(()=>document.querySelector('#bmRange i').offsetLeft) === before + cell, 'the shading follows the token as it moves');
  await ev(()=>Battle.disarm()); await settled(p);

  // ---- a fight with no grid ----
  await ev(()=>BattleMap.toggle()); await settled(p);
  ok(await ev(()=>!document.querySelector('#btMapSlot .bm') && !$('btStage').classList.contains('map-main') && !BattleMap.on()), '✕ hides the grid: back to the cards');
  ok(await ev(()=>Range.dist(S.enemies[0]) === S.enemies[0].dist), 'without the grid the card distance counts again');
  const t5 = await tok(); await key('ArrowRight');
  ok(await tok() === t5, 'arrow keys do nothing with the grid hidden');
  await p.reload(); await settled(p);
  ok(await ev(()=>!BattleMap.on()), 'hiding it is remembered after a reload');
  await ev(()=>{ BattleMap.toggle(); }); await settled(p);
  ok(await ev(()=>BattleMap.on() && !!document.querySelector('#btMapSlot .bm')), '🗺️ Map brings it back');

  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('TEST CRASHED', e); process.exit(1); });
