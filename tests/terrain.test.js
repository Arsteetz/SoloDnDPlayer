// Walls, line of sight, cover, difficult terrain, crawling, jumping, flying, height and falling on the grid map (js/terrain.js).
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
  const answer = async () => { for (let i=0;i<10;i++){ await settled(p); const open = await ev(()=>$('modalOverlay').style.display==='flex'); if(!open) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  const logs = (n=4) => ev(n=>[...document.querySelectorAll('.log-entry')].slice(-n).map(e=>e.innerText.replace(/\n/g,' | ')).join('\n'), n);
  await ev(() => { $('charName').value='Brakka'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[16,14,14,8,10,10][i]); $('charClass').value='Fighter'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(); await s;
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=2; addEnemy(); S.enemies.forEach(e=>{ e.hp=e.maxHp=300; e.attacks = e.attacks.filter(a=>a.kind!=='ranged'); }); });
  await ev(() => { S.weapons = [{ id: 901, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 902, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }];
    $('charHP').value=500; $('charMaxHP').value=500; S.autoHP=false; hpChanged(true); });
  await ev(() => { startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); });
  await settled(p);
  await ev(()=>BattleMap.toggle()); await settled(p);
  ok(await ev(()=>!!window.Terrain && !!document.getElementById('bmTerrain')), 'terrain layer on the map');
  const [g1, g2] = await ev(()=>S.enemies.map(e=>e.id));
  const place = (pc, a, bb) => ev(([pc,a,bb,g1,g2])=>{ const st = BattleMap.state(); st.tokens['pc-1']={x:pc[0],y:pc[1]}; st.tokens['e:'+g1]={x:a[0],y:a[1]}; st.tokens['e:'+g2]={x:bb[0],y:bb[1]}; Object.assign(S.turnUse, { action:false, bonus:false, reaction:false, move:0, attacks:0, extraActions:0, dashes:0, dodging:false, disengaged:false }); if (S.fx) S.fx.reactionUsed = false; S.enemies.forEach(e=>{ delete e.reacted; }); BattleMap.update(); }, [pc,a,bb,g1,g2]);
  const cover = (g) => ev(g=>Terrain.cover('pc-1', S.enemies.find(e=>e.id===g)), g);

  // ---- walls: total cover, no attack, the way around ----
  await place([2,5],[6,5],[15,15]);
  ok(await cover(g1) === '', 'open ground: no cover');
  await ev(()=>{ [4,5,6].forEach(y=>Terrain.set(4,y,'wall')); BattleMap.update(); });
  ok(await cover(g1) === 'total', 'a wall in between gives Total Cover', await cover(g1));
  ok(await ev(g=>/Total Cover/.test(Range.armedWhy({ kind:'weapon', id: 902 }, S.enemies.find(e=>e.id===g)) || ''), g1) === false
    && await ev(g=>Range.weaponCheck(S.weapons[1], S.enemies.find(e=>e.id===g)).ok, g1) === false, 'the Longbow has no shot through the wall (but can walk to one)');
  ok(await ev(g=>Terrain.need('pc-1', S.enemies.find(e=>e.id===g), 5), g1) === 25, 'the way around the wall to melee is 25 ft (no cutting the corner)', await ev(g=>Terrain.need('pc-1', S.enemies.find(e=>e.id===g), 5), g1));
  ok(await ev(()=>Terrain.search('pc-1').ft(5,5)) === 30 && await ev(()=>Terrain.search('pc-1').ft(4,5)) === Infinity, 'path costs: 30 ft to the far side, never into a wall');
  ok(await ev(()=>BattleMap.drop('pc-1', 4, 5)) === false, "a token can't be dropped on a wall");
  // attack with the sword: walks around the wall (25 ft), then attacks
  await ev(()=>Battle.arm('weapon', 901)); await ev(g=>Battle.fire(g), g1); await settled(p);
  let l = await logs(6);
  ok(await ev(g=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1) === 5 && await ev(()=>S.turnUse.move) === 25, 'attacking walks the 25 ft around the wall first', await ev(()=>S.turnUse.move));
  ok(await cover(g1) !== 'total', 'and ends with a clear line to the target');
  // sealed room: no way at all
  await ev(()=>{ Terrain.clear(); for (let x=5;x<=7;x++) for (let y=4;y<=6;y++) if (x!==6||y!==5) Terrain.set(x,y,'wall'); });
  await place([2,5],[6,5],[15,15]);
  ok(await ev(g=>Terrain.need('pc-1', S.enemies.find(e=>e.id===g), 5), g1) === Infinity, 'walled in on every side: no way');
  await ev(()=>Battle.arm('weapon', 901)); await settled(p);
  ok(await ev(g=>/Total Cover/.test(document.querySelector(`.bt-card[data-enemy="${g}"] .bt-why`)?.textContent || ''), g1), 'its card says Total Cover', await ev(g=>document.querySelector(`.bt-card[data-enemy="${g}"] .bt-why`)?.innerText, g1));
  await ev(()=>Battle.disarm());

  // ---- wall lines ----
  await ev(()=>{ Terrain.clear(); Terrain.setEdge(4,5,'v',true); });
  await place([3,5],[4,5],[15,15]);
  ok(await cover(g1) === 'total', 'a wall line between neighbours is Total Cover', await cover(g1));
  ok(await ev(()=>Terrain.search('pc-1').ft(4,6)) === 10 && await ev(()=>Terrain.open(3,5,1,0)) === false, "can't step through a wall line, nor cut its corner diagonally", await ev(()=>Terrain.search('pc-1').ft(4,6)));
  await place([2,5],[6,6],[15,15]);
  const part = await cover(g1);
  ok(part === 'half' || part === 'three-quarters', 'a short wall partly in the way gives partial cover', part);

  // ---- a creature in the way: Half Cover ----
  await ev(()=>Terrain.clear());
  await place([2,5],[6,5],[4,5]);
  ok(await cover(g1) === 'half', 'a creature in the line of fire gives Half Cover', await cover(g1));
  const m1 = await ev(g=>{ const t = S.enemies.find(e=>e.id===g); const c = Range.pcCtx(t, true); const m = SRDEngine.rules.d20Modifiers('attack', { conditions:{} }, { target: { conditions:{} }, ranged: true, ...c }); return { cover: c.cover, penalty: m.penalty, ac: m.coverAC }; }, g1);
  ok(m1.cover === 'half' && m1.penalty === 2 && m1.ac === 2, 'Half Cover is +2 AC in the attack rules', JSON.stringify(m1));
  await ev(g=>{ S.targetId = g; Battle.arm('weapon', 902); }, g1); await settled(p);
  ok(await ev(g=>/Half cover/.test(document.querySelector(`.bt-card[data-enemy="${g}"] .bt-odds`)?.textContent || ''), g1), 'the odds badge shows the cover');
  await ev(g=>Battle.fire(g), g1); await settled(p); l = await logs(3);
  ok(/half cover -2/.test(l), 'the attack roll takes the cover off', l.split('\n').find(x=>/cover/.test(x)));
  const sb0 = await ev(g=>{ const e = S.enemies.find(x=>x.id===g); return [Spells.enemySaveBonus(e,'dex'), Spells.enemySaveBonus(e,'wis')]; }, g1);
  await ev(()=>{ BattleMap.state().tokens['e:'+S.enemies[1].id] = {x:15,y:15}; BattleMap.update(); });
  const sb1 = await ev(g=>{ const e = S.enemies.find(x=>x.id===g); return [Spells.enemySaveBonus(e,'dex'), Spells.enemySaveBonus(e,'wis')]; }, g1);
  ok(sb0[0] === sb1[0] + 2 && sb0[1] === sb1[1], 'Half Cover adds +2 to Dexterity saves only', JSON.stringify([sb0, sb1]));
  // by hand
  await ev(g=>Terrain.setCover(g, 'three-quarters'), g1); await settled(p);
  ok(await cover(g1) === 'three-quarters' && await ev(g=>!!document.querySelector(`.bt-card[data-enemy="${g}"] .bt-cover.cv-three-quarters`), g1), 'cover set by hand on a card');
  await ev(g=>Terrain.setCover(g, ''), g1);
  // a foe attacking a character who has cover
  await ev(()=>Terrain.setCover('pc-1', 'half'));
  await place([2,5],[3,5],[15,15]);
  await ev(g=>{ S.combat.turn = S.combat.order.findIndex(o=>o.id===g); enemyAttack(g, 0, 'pc-1'); }, g1); await settled(p); l = await logs(3);
  ok(/half cover \+2/.test(l), "a foe's attack roll meets the higher AC", l.split('\n').find(x=>/cover/.test(x)));
  await ev(()=>{ Terrain.setCover('pc-1', ''); S.combat.turn = S.combat.order.findIndex(o=>o.id==='pc-1'); });

  // ---- difficult terrain and crawling ----
  await ev(()=>{ Terrain.clear(); for (let y=0;y<BattleMap.state().rows;y++) Terrain.set(3,y,'difficult'); });
  await place([2,5],[15,5],[15,15]);
  ok(await ev(()=>Terrain.search('pc-1').ft(3,5)) === 10 && await ev(()=>Terrain.search('pc-1').ft(4,5)) === 15, 'Difficult Terrain costs double: 10 ft into it, 15 ft across it');
  ok(await ev(()=>BattleMap.drop('pc-1', 4, 5)) && await ev(()=>S.turnUse.move) === 15 && /Difficult Terrain/.test(await logs(2)), 'dragging across it spends 15 ft', await logs(1));
  await ev(()=>{ S.turnUse.move = 0; setCondition('prone', true, 'test', null, true); }); await settled(p);
  ok(await ev(()=>Terrain.mode()) === 'crawl' && await ev(()=>Terrain.search('pc-1').ft(5,5)) === 10 && await ev(()=>Terrain.search('pc-1').ft(3,5)) === 15, 'Prone: crawling costs 10 ft a square, 15 ft in Difficult Terrain');
  ok(await ev(()=>BattleMap.drop('pc-1', 5, 5)) && await ev(()=>S.turnUse.move) === 10 && /crawls/.test(await logs(1)), 'a Prone character crawls', await logs(1));
  await ev(()=>setCondition('prone', false, 'test', null, true));
  // a hostile creature's space is Difficult Terrain only when you can pass at all (same size: blocked)
  await ev(()=>Terrain.clear()); await place([2,5],[3,5],[15,15]);
  ok(await ev(()=>Terrain.search('pc-1').ft(4,5)) === 10 && await ev(()=>Terrain.search('pc-1').ft(3,5)) === Infinity, "can't walk through a hostile creature of your size: go around", await ev(()=>Terrain.search('pc-1').ft(4,5)));
  // in a corridor one square wide the only way is through it
  await ev(()=>{ for (let y=0;y<BattleMap.state().rows;y++) if (y!==5) Terrain.set(3,y,'wall'); });
  ok(await ev(()=>Terrain.search('pc-1').ft(4,5)) === Infinity, 'a hostile creature blocks a corridor');
  await ev(g=>{ S.enemies.find(e=>e.id===g).conditions.unconscious = { source:'test' }; }, g1);
  ok(await ev(()=>Terrain.search('pc-1').ft(4,5)) === 15 && await ev(()=>Terrain.search('pc-1').ft(3,5)) === 10, "an Incapacitated creature's space can be crossed as Difficult Terrain", await ev(()=>Terrain.search('pc-1').ft(4,5)));
  ok(await ev(()=>BattleMap.drop('pc-1', 3, 5)) === false, "but you can't end your move in its space");
  await ev(g=>{ delete S.enemies.find(e=>e.id===g).conditions.unconscious; Terrain.clear(); }, g1);

  // ---- jumping ----
  await place([2,5],[15,5],[15,15]);
  await ev(()=>Terrain.setMode('jump')); await settled(p);
  ok(await ev(()=>JSON.stringify(Terrain.jump())) === JSON.stringify({ long: 8, high: 3, ran: false }), 'standing Long Jump is half the Strength score (STR 16: 8 ft), High Jump 3 ft', await ev(()=>JSON.stringify(Terrain.jump())));
  ok(await ev(()=>BattleMap.drop('pc-1', 4, 5)) === false && /Long Jump/.test(await logs(1)), 'a standing jump of 10 ft is refused');
  await ev(()=>{ S.turnUse.move = 10; });
  ok(await ev(()=>Terrain.jump().long) === 16 && await ev(()=>Terrain.jump().high) === 6, 'with a 10 ft run-up: 16 ft long, 6 ft high');
  await ev(()=>{ Terrain.set(3,5,'water'); Terrain.set(4,5,'water'); Terrain.set(5,5,'difficult'); });
  await ev(()=>Terrain.setMode('jump'));
  const mv0 = await ev(()=>S.turnUse.move);
  ok(await ev(()=>BattleMap.drop('pc-1', 5, 5)) && await ev(()=>S.turnUse.move) === mv0 + 15, 'a 15 ft Long Jump over water costs 15 ft of movement', await logs(3));
  l = await logs(4);
  ok(/Landing in Difficult Terrain/.test(l), 'landing in Difficult Terrain calls for the DC 10 Acrobatics check', l.split('\n').find(x=>/Landing/.test(x)));
  ok(await ev(()=>Terrain.mode()) !== 'jump', 'the jump is used up');
  await ev(()=>{ setCondition('prone', false, 'test', null, true); });

  // ---- deep water, swimming ----
  await ev(()=>{ Terrain.clear(); Terrain.set(3,5,'water'); }); await place([2,5],[15,5],[15,15]);
  ok(await ev(()=>Terrain.search('pc-1').ft(3,5)) === 10, 'swimming costs double without a Swim Speed');
  await ev(()=>Terrain.setSpeed('swim', 30));
  ok(await ev(()=>Terrain.search('pc-1').ft(3,5)) === 5 && /swim 30/.test(await ev(()=>$('charSpeed').value)), 'a Swim Speed swims at full speed (kept in the Speed box)', await ev(()=>$('charSpeed').value));

  // ---- flying and height ----
  await ev(()=>{ Terrain.clear(); for (let y=0;y<BattleMap.state().rows;y++) Terrain.set(3,y,'difficult'); Terrain.setSpeed('fly', 60); Terrain.setMode('fly'); }); await settled(p);
  await place([2,5],[3,5],[15,15]);
  ok(await ev(()=>parseInt($('charSpeed').value)) === 30 && await ev(()=>Terrain.budget().total) === 60 && await ev(()=>Battle.moveLeft()) === 30, 'Fly 60 ft: the flying budget is 60, the walking Speed is unchanged', await ev(()=>$('charSpeed').value));
  ok(await ev(()=>Terrain.search('pc-1').ft(4,6)) === 10, 'flying ignores Difficult Terrain', await ev(()=>Terrain.search('pc-1').ft(4,6)));
  await ev(()=>{ S.turnUse.disengaged = true; Terrain.rise(1); Terrain.rise(1); Terrain.rise(1); }); await settled(p);
  ok(await ev(()=>BattleMap.state().tokens['pc-1'].z) === 15 && await ev(()=>S.turnUse.move) === 15, 'flying up 15 ft spends 15 ft');
  ok(await ev(g=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1) === 15, 'height counts toward distance: a neighbour 15 ft below is 15 ft away', await ev(g=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1));
  ok(await ev(g=>Range.weaponCheck(S.weapons[0], S.enemies.find(e=>e.id===g)).ok, g1) === false, 'a sword on the ground cannot reach it');
  ok(await ev(()=>!!document.querySelector('.bm-tok[data-key="pc-1"] .bm-z')), 'the token shows its height');
  ok(await ev(()=>BattleMap.drop('pc-1', 3, 5)), 'a flyer can pass over a creature on the ground');
  // falling: knocked Prone in the air
  const hp0 = await ev(()=>parseInt($('charHP').value));
  await ev(()=>{ const t = BattleMap.state().tokens['pc-1']; t.x = 8; t.y = 8; t.z = 30; t.flying = true; setCondition('prone', true, 'test', null, true); }); await settled(p);
  l = await logs(4);
  ok(await ev(()=>!BattleMap.state().tokens['pc-1'].z) && /falls 30 ft/.test(l) && await ev(()=>parseInt($('charHP').value)) < hp0, 'knocked Prone while flying: falls 30 ft for 3d6', l.split('\n').find(x=>/falls/.test(x)));
  await ev(()=>{ setCondition('prone', false, 'test', null, true); Terrain.setMode('walk'); Terrain.setSpeed('fly', 0); Terrain.setSpeed('swim', 0); });
  ok(await ev(()=>$('charSpeed').value) === '30ft', 'clearing the special speeds restores the Speed box', await ev(()=>$('charSpeed').value));
  // climbing without a Climb Speed costs double
  await ev(()=>{ Terrain.clear(); S.turnUse.move = 0; Terrain.rise(1); });
  ok(await ev(()=>BattleMap.state().tokens['pc-1'].z) === 5 && await ev(()=>S.turnUse.move) === 10, 'climbing 5 ft without a Climb Speed costs 10 ft');
  await ev(()=>Terrain.setHeight('pc-1', 0));
  // a foe set on a ledge by hand
  await place([2,5],[3,5],[15,15]);
  await ev(g=>Terrain.setHeight(S.enemies.find(e=>e.id===g), 25), g1);
  ok(await ev(g=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1) === 25, 'a goblin on a 25 ft ledge is 25 ft away from the hero under it');
  await ev(g=>Terrain.setHeight(S.enemies.find(e=>e.id===g), 0), g1);

  // ---- foes path around walls ----
  await ev(()=>{ Terrain.clear(); [4,5,6].forEach(y=>Terrain.set(4,y,'wall')); });
  await place([2,5],[6,5],[15,15]);
  await ev(g=>{ const e = S.enemies.find(x=>x.id===g); e.fxEffects = []; e.effects = []; e.conditions = {}; S.combat.round++; S.combat.turn = S.combat.order.findIndex(o=>o.id===g); enemyAttack(g, 0, 'pc-1'); }, g1); await settled(p);
  l = await logs(6);
  ok(await ev(g=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g1) === 5 && /moves 25 ft closer/.test(l) && /Scimitar|attack/i.test(l), 'a foe walks 25 ft around the wall and attacks', l.split('\n').find(x=>/closer/.test(x)));
  const gp = await ev(g=>BattleMap.state().tokens['e:'+g], g1);
  ok(await ev(()=>Terrain.at(4,5)) === 'wall' && !(gp.x === 4), 'and never stands in the wall', JSON.stringify(gp));
  await ev(()=>{ S.combat.turn = S.combat.order.findIndex(o=>o.id==='pc-1'); });

  // ---- spells: a clear path; an area that starts at a point is measured from that point ----
  await ev(()=>{ Terrain.clear(); [4,5,6].forEach(y=>Terrain.set(4,y,'wall')); S.spells = [{ id: 801, name: 'Fireball', level: '3' }, { id: 802, name: 'Hold Person', level: '2' }]; });
  await place([2,5],[5,5],[15,15]);
  const sc = await ev(g=>{ const e = S.enemies.find(x=>x.id===g); return [Terrain.mapCover('pc-1', e), Terrain.spellMapCover('pc-1', e, S.spells[0]), Terrain.spellMapCover('pc-1', e, S.spells[1]), Range.armedWhy({ kind:'spell', id: 802 }, e), Range.armedWhy({ kind:'spell', id: 801 }, e)]; }, g1);
  ok(sc[0] === 'total' && sc[2] === 'total' && sc[1] !== 'total' && sc[4] === null, 'behind a pillar: no clear path for Hold Person, but a Fireball can burst beside it', JSON.stringify(sc));
  await ev(()=>{ Terrain.clear(); for (let x=4;x<=6;x++) for (let y=4;y<=6;y++) if (x!==5||y!==5) Terrain.set(x,y,'wall'); });
  ok(await ev(g=>Terrain.spellMapCover('pc-1', S.enemies.find(x=>x.id===g), S.spells[0]), g1) === 'total', 'a sealed room keeps a Fireball out');
  await ev(()=>{ S.spells = []; });

  // ---- painting with the mouse, saving, reloading ----
  await ev(()=>{ Terrain.clear(); if (!BattleMap.all().open) BattleMap.toggleSettings(); }); await settled(p);
  ok(await ev(()=>/Paint terrain/.test(document.querySelector('.bm-settings').innerText)), 'the terrain brush is in Set up');
  await ev(()=>Terrain.setBrush('wall')); await settled(p);
  await ev(()=>{ const sc = document.querySelector('.bm-scroll'); sc.scrollLeft = 0; sc.scrollTop = 0; });   // the map opens centred on the character: scroll back to the corner this test paints in
  const board = await (await p.$('#bmBoard')).boundingBox(); const cell = await ev(()=>BattleMap.state().cell*BattleMap.state().zoom);
  await p.mouse.move(board.x + cell*10.5, board.y + cell*2.5); await p.mouse.down(); await p.mouse.move(board.x + cell*12.5, board.y + cell*2.5, { steps: 8 }); await p.mouse.up(); await settled(p);
  ok(await ev(()=>[10,11,12].every(x=>Terrain.at(x,2)==='wall')), 'dragging the wall brush paints squares', await ev(()=>JSON.stringify(BattleMap.state().terrain)));
  await ev(()=>Terrain.setBrush('edge')); await settled(p);
  await ev(c=>{ document.querySelector('.bm-scroll').scrollTop = Math.max(0, c * 6.5 - document.querySelector('.bm-scroll').clientHeight / 2); }, cell);   // row 6 in view in the grid's own scroll box
  const board2 = await (await p.$('#bmBoard')).boundingBox();
  await p.mouse.click(board2.x + cell*10.02, board2.y + cell*6.5); await settled(p);
  ok(await ev(()=>!!BattleMap.state().edges['10,6,v']), 'clicking near a grid line draws a wall line', await ev(()=>JSON.stringify(BattleMap.state().edges)));
  ok(await ev(()=>document.querySelectorAll('#bmTerrain .tr-wall').length === 3 && document.querySelectorAll('#bmTerrain .tr-edge').length === 1), 'walls are drawn on the map');
  await ev(()=>Terrain.setBrush('')); await ev(()=>saveNow());
  await p.reload(); await settled(p);
  ok(await ev(()=>[10,11,12].every(x=>Terrain.at(x,2)==='wall') && !!BattleMap.state().edges['10,6,v']), 'terrain is saved with the map and survives a reload');
  ok(await ev(()=>document.querySelectorAll('#bmTerrain .tr-wall').length === 3), 'and is drawn again after the reload');

  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
