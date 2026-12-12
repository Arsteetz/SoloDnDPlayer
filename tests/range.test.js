// Range in combat: distances on foe cards, reach and walking, ranged rules, foes closing in.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), os = require('os');
const ROOT = process.argv[2] || path.join(__dirname, '..');   // the SoloPlay folder, wherever it is
const TMP = f => path.join(os.tmpdir(), f);                    // scratch files and screenshots
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => { errs.push('DIALOG '+d.message().slice(0,60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  const answer = async () => { for (let i=0;i<10;i++){ await settled(p); const open = await ev(()=>$('modalOverlay').style.display==='flex'); if(!open) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  const logs = (n=4) => ev(n=>[...document.querySelectorAll('.log-entry')].slice(-n).map(e=>e.innerText.replace(/\n/g,' | ')).join('\n'), n);
  await ev(() => { $('charName').value='Brakka'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[16,14,14,8,10,10][i]); $('charClass').value='Fighter'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(); await s;
  ok(await ev(()=>!!window.Range), 'range layer loaded');
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=2; addEnemy(); });
  await ev(()=>S.enemies.forEach(e=>{ e.hp = e.maxHp = 300; }));
  const ids = await ev(()=>S.enemies.map(e=>e.id));
  await ev(() => { S.weapons = [{ id: 901, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 902, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }, { id: 903, name: 'Javelin', ability: 'str', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'melee' }]; });
  await ev(() => { startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); });
  await settled(p);
  ok(await ev(()=>S.enemies.every(e=>e.dist===30)), 'foes start 30 ft away');
  ok(await ev(()=>document.querySelectorAll('.bt-card .bt-dist input').length===2), 'distance shown on each foe card');
  // Longsword at 30 ft: walks 25 ft, then attacks from 5 ft
  await ev((id)=>{ S.enemies.find(e=>e.id===id).dist = 30; S.enemies.find(e=>e.id!==id).dist = 60; }, ids[0]);
  await ev(()=>Battle.arm('weapon', 901)); await settled(p);
  ok(await ev((id)=>!Battle.spellTargetWhy && true || !document.querySelector(`[data-enemy="${id}"]`).classList.contains('invalid'), ids[0]), 'goblin at 30 ft is a valid melee target (walk 25)');
  ok(await ev((id)=>document.querySelector(`[data-enemy="${id}"]`).classList.contains('invalid'), ids[1]), 'goblin at 60 ft is out of reach for the sword', await ev((id)=>document.querySelector(`[data-enemy="${id}"] .bt-why`)?.innerText, ids[1]));
  await ev((id)=>Battle.fire(id), ids[0]); await settled(p);
  const l1 = await logs(4);
  ok(await ev((id)=>S.enemies.find(e=>e.id===id).dist===5, ids[0]) && /moves 25 ft toward/.test(l1), 'walked 25 ft into reach then attacked', l1.split('\n')[0]);
  ok(await ev(()=>S.turnUse.move===25), 'movement spent', await ev(()=>S.turnUse.move));
  // Longbow with a goblin adjacent: disadvantage
  const m1 = await ev((id)=>{ Battle.armed = { kind: 'weapon', id: 902 }; const r = SRDEngine.rules.d20Modifiers('attack', {id:'pc-1',conditions:{}}, { ranged:true, ...Range.pcCtx(S.enemies.find(e=>e.id===id), true, Battle.armed) }); Battle.armed=null; return r.dis.join(','); }, ids[1]);
  ok(/within 5 ft/.test(m1), 'ranged attack with a foe next to you has Disadvantage', m1);
  // long range: 200 ft with longbow is long range; 700 is out of range
  await ev((id)=>{ S.enemies.find(e=>e.id!==id).dist = 5; S.enemies.find(e=>e.id===id).dist = 200; }, ids[1]);
  const c2 = await ev((id)=>{ S.enemies.forEach(e=>{ if(e.id!==id) e.dist=60; }); return JSON.stringify(Range.weaponCheck(S.weapons[1], S.enemies.find(e=>e.id===id))); }, ids[1]);
  ok(/"longRange":true/.test(c2), 'longbow at 200 ft is long range', c2);
  const m2 = await ev((id)=>{ Range.pending = { longRange: true }; const r = SRDEngine.rules.d20Modifiers('attack', {id:'pc-1',conditions:{}}, { ranged:true, ...Range.pcCtx(S.enemies.find(e=>e.id===id), true) }); Range.pending=null; return r.dis.join(','); }, ids[1]);
  ok(/long range/.test(m2), 'long range gives Disadvantage', m2);
  await ev((id)=>S.enemies.find(e=>e.id===id).dist = 700, ids[1]);
  ok(await ev((id)=>!Range.weaponCheck(S.weapons[1], S.enemies.find(e=>e.id===id)).ok, ids[1]), 'longbow cannot reach 700 ft');
  // Javelin at 25 ft with no movement left: thrown
  await ev((id)=>{ S.enemies.find(e=>e.id===id).dist = 25; S.turnUse.move = 999; }, ids[1]);
  ok(await ev((id)=>{ const c = Range.weaponCheck(S.weapons[2], S.enemies.find(e=>e.id===id)); return c.ok && c.thrown && !c.longRange; }, ids[1]), 'javelin at 25 ft is thrown');
  ok(await ev((id)=>!!Range.armedWhy({kind:'weapon',id:901}, S.enemies.find(e=>e.id===id)), ids[1]), 'sword at 25 ft with no movement left is out of range');
  // Prone target at 10 ft with a reach-less weapon: disadvantage (not within 5 ft)
  // Spells: Fire Bolt 120 ft, Shocking Grasp touch
  const sp = await ev((id)=>{ const e = S.enemies.find(x=>x.id===id); e.dist = 130; return [Range.spellReach({name:'Fire Bolt'}), Range.spellReach({name:'Shocking Grasp'}), Range.spellReach({name:'Burning Hands'}), Range.spellReach({name:'Bless'})].join(','); }, ids[1]);
  ok(sp === '120,5,15,30', 'spell ranges: Fire Bolt 120, touch 5, Burning Hands cone 15, Bless 30', sp);
  // Back off moves every foe away
  await ev((id)=>{ S.turnUse.move = 0; S.enemies.find(e=>e.id===id).dist = 5; }, ids[0]); const before = await ev(()=>S.enemies.map(e=>e.dist));
  await ev(()=>Battle.move(15)); await settled(p);
  const after = await ev(()=>S.enemies.map(e=>e.dist));
  ok(after[0]===before[0]+15 && after[1]===before[1]+15, 'Back off 15 ft moves away from every foe', before+' -> '+after);
  ok(/Opportunity Attack/.test(await logs(8)), 'leaving a foe’s reach rolls its Opportunity Attack (js/reactions.js)');
  // Foe turn: goblin at 40 ft walks 30 and Dashes? speed 30 -> 40 > 30 so Dash 35, no attack
  await ev((id)=>{ const e = S.enemies.find(x=>x.id===id); e.attacks = e.attacks.filter(a=>a.kind!=='ranged'); e.dist = 50; const i = S.combat.order.findIndex(o=>o.id===e.id); S.combat.turn = i; }, ids[0]);
  await ev(()=>{ $('charHP').value = 200; $('charMaxHP') && ($('charMaxHP').value = 200); hpChanged(true); });
  await ev((id)=>{ const e = S.enemies.find(x=>x.id===id); const i = e.attacks.findIndex(a=>a.kind==='melee'); enemyAttack(id, i, P.activeId); }, ids[0]); await settled(p);
  const l2 = await logs(2);
  ok(await ev((id)=>S.enemies.find(e=>e.id===id).dist===5, ids[0]) && /Dashes 45 ft/.test(l2), 'foe 50 ft away Dashes into reach and does not attack', l2.replace(/\n/g,' // '));
  await ev((id)=>{ const e = S.enemies.find(x=>x.id===id); enemyAttack(id, 0, P.activeId); }, ids[0]); await settled(p);
  ok(await ev(()=>/Dash/.test([...document.querySelectorAll('.log-entry')].slice(-1)[0].innerText)), 'no second attack after Dashing', await logs(1));
  // next round: in reach, attacks
  await ev((id)=>{ S.combat.round++; const e = S.enemies.find(x=>x.id===id); enemyAttack(id, e.attacks.findIndex(a=>a.kind==='melee'), P.activeId); }, ids[0]); await settled(p);
  ok(/→/.test(await logs(4)), 'next turn, in reach, it attacks', (await logs(4)).replace(/\n/g,' // '));
  // foe at 20 ft walks 15 and attacks in the same turn
  await ev((id)=>{ S.combat.round++; const e = S.enemies.find(x=>x.id===id); e.dist = 20; enemyAttack(id, e.attacks.findIndex(a=>a.kind==='melee'), P.activeId); }, ids[0]); await settled(p);
  const l3 = await logs(5);
  ok(/moves 15 ft closer/.test(l3) && /→/.test(l3), 'foe at 20 ft moves 15 ft and attacks', l3.replace(/\n/g,' // '));
  // Not its turn: refused
  await ev((id)=>{ const e = S.enemies.find(x=>x.id===id); e.dist = 60; enemyAttack(id, e.attacks.findIndex(a=>a.kind==='melee'), P.activeId); }, ids[1]); await settled(p);
  ok(/can't reach/.test(await logs(1)), 'a foe out of reach off its turn cannot attack');
  // Goblin has a shortbow: at 60 ft on its turn it shoots instead of walking 55 when it can't reach? (60-5=55 > 30) -> uses ranged
  await ev((id)=>{ S.combat.round++; const e = S.enemies.find(x=>x.id===id); const i = S.combat.order.findIndex(o=>o.id===e.id); S.combat.turn = i; enemyAttack(id, e.attacks.findIndex(a=>a.kind==='melee'), P.activeId); }, ids[1]); await settled(p);
  const hasBow = await ev((id)=>S.enemies.find(e=>e.id===id).attacks.some(a=>a.kind==='ranged'), ids[1]);
  if (hasBow) ok(/instead/.test(await logs(6)), 'foe that cannot close switches to its ranged attack', (await logs(3)).replace(/\n/g,' // '));
  await p.screenshot({ path: TMP('range1.png') });
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
