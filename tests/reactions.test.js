// Opportunity Attacks and other reactions (js/reactions.js): foes and Auto allies roll, Player characters are asked.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = []; const asked = []; let answerYes = true;
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => { asked.push(d.message()); answerYes ? d.accept() : d.dismiss(); });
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
  await ev(() => { S.weapons = [{ id: 901, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }];
    $('charHP').value=500; $('charMaxHP').value=500; S.autoHP=false; hpChanged(true); });
  const myTurn = () => ev(() => { clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o=>o.id==='pc-1'); announceTurn(); clearTimeout(autoTimer); });
  await ev(() => { startCombat(); clearTimeout(autoTimer); }); await myTurn(); await settled(p);
  await ev(()=>BattleMap.toggle()); await settled(p);
  ok(await ev(()=>!!window.Reactions), 'reactions file loaded');
  const [g1, g2] = await ev(()=>S.enemies.map(e=>e.id));
  const place = (pc, a, bb) => ev(([pc,a,bb,g1,g2])=>{ const st = BattleMap.state(); st.tokens['pc-1']={x:pc[0],y:pc[1]}; st.tokens['e:'+g1]={x:a[0],y:a[1]}; st.tokens['e:'+g2]={x:bb[0],y:bb[1]};
    Object.assign(S.turnUse, { action:false, bonus:false, reaction:false, move:0, attacks:0, extraActions:0, dashes:0, dodging:false, disengaged:false }); if (S.fx) S.fx.reactionUsed = false; S.enemies.forEach(e=>{ delete e.reacted; e.fxEffects=[]; e.effects=[]; e.conditions={}; }); BattleMap.update(); }, [pc,a,bb,g1,g2]);
  const count = async re => (await logs(12)).split('\n').filter(x=>re.test(x)).length;
  const clearLog = () => ev(()=>{ document.querySelectorAll('.log-entry').forEach(e=>e.remove()); });

  // ---- a character walks out of a foe's reach: the foe attacks by itself ----
  await place([5,5],[6,5],[15,15]); await clearLog();
  ok(await ev(()=>BattleMap.drop('pc-1', 2, 5)), 'the character moves away');
  let l = await logs(8);
  ok(/Opportunity Attack/.test(l) && /Goblin Warrior 1: Scimitar/.test(l) && await ev(g=>S.enemies.find(e=>e.id===g).reacted === true, g1), 'leaving a foe\'s reach: it rolls an Opportunity Attack', l.split('\n').find(x=>/Opportunity/.test(x)));
  ok(await ev(()=>BattleMap.state().tokens['pc-1'].x) === 2 && await ev(()=>S.turnUse.move) === 15, 'and the move still finishes');
  await ev(()=>{ BattleMap.state().tokens['pc-1'].x = 5; S.turnUse.move = 0; BattleMap.update(); }); await clearLog();
  await ev(()=>BattleMap.drop('pc-1', 2, 5));
  ok(await count(/Opportunity Attack:/) === 0, 'one Reaction a round: no second Opportunity Attack');
  // moving around inside its reach does not provoke
  await place([5,5],[6,5],[15,15]); await clearLog();
  await ev(()=>BattleMap.drop('pc-1', 5, 4));
  ok(await count(/Opportunity Attack:/) === 0, 'moving within reach does not provoke');
  // Disengage
  await place([5,5],[6,5],[15,15]); await clearLog();
  await ev(()=>{ S.turnUse.disengaged = true; BattleMap.drop('pc-1', 2, 5); });
  ok(await count(/Opportunity Attack:/) === 0, 'Disengage: no Opportunity Attack');
  // an Incapacitated foe can't react; its Reaction comes back on its turn
  await place([5,5],[6,5],[15,15]); await clearLog();
  await ev(g=>{ S.enemies.find(e=>e.id===g).conditions.stunned = { source:'test' }; BattleMap.drop('pc-1', 2, 5); }, g1);
  ok(await count(/Opportunity Attack:/) === 0, 'a Stunned foe makes no Opportunity Attack');
  await ev(g=>{ const e = S.enemies.find(x=>x.id===g); e.conditions = {}; e.reacted = true; clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o=>o.id===g); announceTurn(); clearTimeout(autoTimer); }, g1);
  ok(await ev(g=>!S.enemies.find(e=>e.id===g).reacted, g1), 'a foe gets its Reaction back when its turn starts');
  await myTurn();
  // a wall between them: no attack
  await place([5,5],[6,5],[15,15]); await clearLog();
  await ev(()=>{ Terrain.setEdge(6,5,'v',true); Terrain.setEdge(6,4,'v',true); Terrain.setEdge(6,6,'v',true); BattleMap.drop('pc-1', 2, 5); });
  ok(await count(/Opportunity Attack:/) === 0, 'no Opportunity Attack through a wall');
  await ev(()=>Terrain.clear());
  // teleport (free move) does not provoke
  await place([5,5],[6,5],[15,15]); await clearLog();
  await ev(()=>{ if (BattleMap.freeMove) BattleMap.freeMove('pc-1', 30, 'Misty Step'); });
  if (await ev(()=>!!(BattleMap.free && BattleMap.free()))) { await ev(()=>BattleMap.drop('pc-1', 1, 5)); ok(await count(/Opportunity Attack:/) === 0, 'teleporting does not provoke'); }
  // attacking a foe by walking past another one: the shortest safe way is preferred
  await place([5,5],[5,6],[9,5]); await clearLog();
  await ev(()=>Battle.arm('weapon', 901)); await ev(g=>Battle.fire(g), g2); await settled(p);
  ok(await count(/Opportunity Attack:/) === 1 && await ev(g=>BattleMap.feet(S.enemies.find(e=>e.id===g), 'pc-1'), g2) === 5, 'walking to another foe out of the first one\'s reach provokes once', await logs(2));

  // ---- a foe leaves a Player character's reach: with the switch on "ask" the player is asked ----
  // (the switches' other settings, use and keep, are covered in tests/switches-thrown.test.js)
  await ev(()=>{ S.fx = S.fx || {}; S.fx.spend = Object.assign(S.fx.spend || {}, { 'Opportunity Attack': 'ask', 'Shield': 'ask', 'Reaction features': 'ask' }); });
  await place([5,5],[6,5],[15,15]); await clearLog(); asked.length = 0; answerYes = true;
  await ev(g=>{ Terrain.go(S.enemies.find(e=>e.id===g), [{x:7,y:5,ft:5},{x:8,y:5,ft:10}], ()=>{}); }, g1); await settled(p);
  l = await logs(8);
  ok(asked.length === 1 && /Opportunity Attack with Longsword/.test(asked[0]), 'the player is asked before the Reaction is used', asked[0] && asked[0].replace(/\n+/g,' '));
  ok(/Opportunity Attack/.test(l) && /Longsword/.test(l) && await ev(()=>S.fx.reactionUsed === true && S.turnUse.action === false), 'yes: the attack is rolled, the Reaction is spent, the Action is not', l.split('\n').find(x=>/Longsword/.test(x)));
  await place([5,5],[6,5],[15,15]); await clearLog(); asked.length = 0; answerYes = false;
  await ev(g=>{ Terrain.go(S.enemies.find(e=>e.id===g), [{x:7,y:5,ft:5},{x:8,y:5,ft:10}], ()=>{}); }, g1); await settled(p);
  ok(asked.length === 1 && await count(/Opportunity Attack:/) === 0 && await ev(()=>!S.fx.reactionUsed), 'no: nothing is rolled and the Reaction is kept');
  // an Auto ally rolls without asking
  await place([5,5],[6,5],[15,15]); await clearLog(); asked.length = 0; answerYes = true;
  await ev(g=>{ memberById('pc-1').control = 'auto'; Terrain.go(S.enemies.find(e=>e.id===g), [{x:7,y:5,ft:5}], ()=>{}); }, g1); await settled(p);
  ok(asked.length === 0 && await count(/Opportunity Attack:/) === 1, 'an Auto ally rolls its Opportunity Attack without asking');
  await ev(()=>{ memberById('pc-1').control = 'player'; });
  // a foe walking up to attack someone else passes the character
  await place([5,5],[6,5],[15,15]); await clearLog(); asked.length = 0;
  await ev(g=>{ S.combat.round++; clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o=>o.id===g); const st = BattleMap.state(); st.tokens['e:'+g] = {x:5,y:6}; BattleMap.update(); BattleMap.retreat(S.enemies.find(e=>e.id===g), 30); }, g1); await settled(p);
  ok(asked.length === 1, 'a foe that retreats on its turn provokes too');
  await myTurn();

  // ---- theatre of the mind ----
  await ev(()=>BattleMap.toggle()); await settled(p);
  await ev(g=>{ S.enemies.forEach(e=>{ delete e.reacted; e.dist = e.id === g ? 5 : 60; }); S.turnUse.move = 0; S.turnUse.disengaged = false; S.fx.reactionUsed = false; }, g1); await clearLog();
  await ev(()=>Range.backOff(15)); await settled(p);
  l = await logs(6);
  ok(/Opportunity Attack/.test(l) && /Scimitar/.test(l), 'without the map: backing off rolls the Opportunity Attack', l.split('\n').find(x=>/Opportunity/.test(x)));

  // ---- Shield ----
  await ev(g=>{ S.enemies.forEach(e=>{ delete e.reacted; e.dist = 5; }); S.fx.reactionUsed = false; S.turnUse.reaction = false;
    S.spells = [{ id: 811, name: 'Shield', level: '1', prepared: true }]; S.spellSlots[1] = { max: 2, used: 0 }; $('spellAbility').value = 'int'; }, g1);
  await ev(()=>{ S.fx.spend = Object.assign(S.fx.spend || {}, { 'Shield': 'ask' }); });
  asked.length = 0; answerYes = true; let shield = null;
  for (let i = 0; i < 60 && !shield; i++) {
    await clearLog(); await ev(g=>{ S.fx.reactionUsed = false; S.effects = []; S.spellSlots[1].used = 0; enemyAttack(g, 0, 'pc-1'); }, g1);
    l = await logs(6); if (/casts Shield/i.test(l)) shield = l;
  }
  ok(!!shield && /MISS/.test(shield) && asked.some(a=>/Cast Shield/.test(a)), 'Shield: asked when +5 AC turns a hit into a miss, then the attack misses', shield && shield.split('\n').find(x=>/To hit/.test(x)));
  ok(await ev(()=>S.spellSlots[1].used === 1 && S.fx.reactionUsed === true), 'Shield spends a level 1 slot and the Reaction');
  await ev(()=>{ S.spells = []; S.effects = []; S.fx.reactionUsed = false; });

  // ---- a foe's Parry ----
  await ev(() => { $('newEnemyName').value='Knight'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); const k = S.enemies[S.enemies.length-1]; k.hp = k.maxHp = 500; k.dist = 5; });
  const kn = await ev(()=>S.enemies[S.enemies.length-1].id); let parry = null;
  // the d20 walks 1, 2 ... 20 (Math.random held for each attack), so a narrow hit comes within 20 tries: random rolls missed
  // the Parry window (a d20 of 13 or 14) in all 80 tries about once in 4,500 runs
  for (let i = 0; i < 40 && !parry; i++) {
    await clearLog(); await ev(([k, i])=>{ const e = S.enemies.find(x=>x.id===k); delete e.reacted; const R = Math.random, v = (i % 20 + 0.5) / 20; Math.random = () => v; try { FX.attackWith(S.weapons[0], { target: e, keepTurn: true }); } finally { Math.random = R; } }, [kn, i]);
    l = await logs(4); if (/Parry/.test(l)) parry = l;
  }
  ok(!!parry && /MISS/.test(parry) && await ev(k=>S.enemies.find(x=>x.id===k).reacted === true, kn), "a Knight's Parry turns a narrow hit into a miss and spends its Reaction", parry && parry.split('|').find(x=>/Parry/.test(x)));

  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
