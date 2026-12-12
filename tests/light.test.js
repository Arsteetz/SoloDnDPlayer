// Lighting and obscurement: card pickers, scene light, painted map squares, unseen attacker/target, "a creature you can see".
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
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  const answer = async () => { for (let i=0;i<10;i++){ await settled(p); const open = await ev(()=>$('modalOverlay').style.display==='flex'); if(!open) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  // a human cleric (no darkvision)
  await ev(() => { $('charName').value='Mira'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[10,12,14,8,16,12][i]); $('charSpecies') && ($('charSpecies').value='Human'); $('charSenses').value=''; $('charClass').value='Cleric'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(); await s;
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); $('charSenses').value=''; if (!S.spells.some(x=>x.name==='Sacred Flame')) S.spells.push({ id: 801, name: 'Sacred Flame', level: 'Cantrip', prepared: true }); });
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); S.enemies.forEach(e=>{ e.hp=e.maxHp=300; e.dist=5; }); startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); });
  await settled(p);
  const gid = await ev(()=>S.enemies[0].id);
  ok(await ev(()=>!!window.Light && !!document.querySelector('.bt-scene-light select')), 'scene light picker in the top bar');
  ok(await ev(()=>document.querySelectorAll('.bt-card .bt-light').length===1 && document.querySelectorAll('.bt-pc .bt-light').length===1), 'light picker on the foe card and the party card');
  ok(await ev(()=>/Darkvision/.test(Light.senses(S.enemies[0].id))), 'goblin senses come from its stat block', await ev(()=>Light.senses(S.enemies[0].id)));
  // goblin in darkness: you (no darkvision) can't see it -> Disadvantage; it sees you (darkvision) only if you're lit
  await ev((g)=>Light.set(g, 'dark'), gid); await settled(p);
  const atk = () => ev((g)=>{ const t = S.enemies.find(e=>e.id===g); const a = { id: P.activeId, conditions: {}, ...Light.of(P.activeId) }; const r = SRDEngine.rules.d20Modifiers('attack', a, { target: { id: t.id, conditions: {}, ...Light.of(t) } }); return { adv: r.adv.join(','), dis: r.dis.join(',') }; }, gid);
  let r = await atk();
  ok(/can't see the target/.test(r.dis), 'attacking a goblin in darkness without Darkvision: Disadvantage', r.dis);
  await ev(()=>{ $('charSenses').value = 'Darkvision 60ft'; }); r = await atk();
  ok(!r.dis, 'with Darkvision the darkness does not matter', r.dis);
  await ev((g)=>Light.set(g, 'heavy'), gid); r = await atk();
  ok(/heavily obscured/.test(r.dis), 'heavily obscured: Disadvantage even with Darkvision', r.dis);
  // the goblin attacks you while you stand in heavy fog: it can't see you -> Disadvantage; you can't see it -> it has Advantage? (unseen attacker)
  await ev((g)=>{ Light.set(g, ''); Light.set('pc-1', 'heavy'); }, gid);
  const eo = await ev((g)=>{ const e = S.enemies.find(x=>x.id===g); const m = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: {}, ...Light.of(e) }, { target: { id: P.activeId, conditions: {}, ...Light.of(P.activeId) } }); return { adv: m.adv.join(','), dis: m.dis.join(',') }; }, gid);
  ok(/can't see the target/.test(eo.dis) && !eo.adv, 'you in heavy fog: the goblin can\'t see you (Disadvantage on its attack)', JSON.stringify(eo));
  await ev(()=>Light.set('pc-1', '')); 
  // the sheet's real attack path: odds badge shows disadvantage for a target in darkness (no darkvision)
  await ev((g)=>{ $('charSenses').value=''; Light.set(g, 'dark'); Battle.arm('weapon', S.weapons[0].id); Battle.render(); }, gid); await settled(p);
  ok(/darkness/.test(await ev(()=>document.querySelector('.bt-odds')?.innerText || '')), 'the attack odds on the card show the darkness', await ev(()=>document.querySelector('.bt-odds')?.innerText.replace(/\n/g,' / ')));
  await ev(()=>Battle.disarm && Battle.disarm());
  // Sacred Flame needs a creature you can see
  const sf = await ev(()=>S.spells.find(x=>x.name==='Sacred Flame').id);
  ok(await ev(()=>Light.needsSight(S.spells.find(x=>x.name==='Sacred Flame'))), 'Sacred Flame needs sight (same test as the engine)');
  const why = await ev(([id,g])=>{ Battle.castUI(id); return Battle.spellTargetWhy(Battle.armed, g); }, [sf, gid]);
  ok(/needs a creature you can see/.test(why || ''), 'Sacred Flame refuses a goblin you can\'t see', why);
  await ev((g)=>{ Light.set(g, 'dim'); Battle.armed = null; }, gid);
  const why2 = await ev(([id,g])=>{ Battle.castUI(id); const w = Battle.spellTargetWhy(Battle.armed, g); Battle.armed = null; return w; }, [sf, gid]);
  ok(!why2, 'dim light: Sacred Flame is fine', why2);
  // scene light
  await ev((g)=>{ Light.set(g, ''); Light.setScene('dark'); }, gid); await settled(p);
  ok(await ev((g)=>Light.level(g) === 'dark' && S.enemies.find(e=>e.id===g).obscured === 'dark', gid), 'scene darkness reaches every creature');
  await ev(()=>Light.setScene('bright'));
  // painted map squares
  await ev(()=>BattleMap.toggle()); await settled(p);
  await ev((g)=>{ const st = BattleMap.state(); st.tokens['pc-1'] = {x:2,y:2}; st.tokens['e:'+g] = {x:3,y:2}; BattleMap.paint(3,2,'heavy'); BattleMap.update(); Battle.render(); }, gid); await settled(p);
  ok(await ev((g)=>Light.level(g) === 'heavy' && Light.level('pc-1') === 'bright', gid), 'a painted square gives its light to the creature standing there');
  ok(await ev(()=>document.querySelectorAll('#bmLight i.lt-heavy').length === 1), 'painted square drawn on the map');
  // paint with the mouse
  await ev(()=>{ BattleMap.toggleSettings(); BattleMap.setBrush('dark'); }); await settled(p);
  const cellPx = await ev(()=>BattleMap.state().cell * BattleMap.state().zoom);
  await ev(c=>{ const sc = document.querySelector('#btMapSlot .bm-scroll'); sc.scrollLeft = 0; sc.scrollTop = Math.max(0, c * 5.5 - sc.clientHeight / 2); }, cellPx);   // row 5 in view in the grid's own scroll box
  const bb = await (await p.$('#bmBoard')).boundingBox();
  await p.mouse.move(bb.x + cellPx*5.5, bb.y + cellPx*5.5); await p.mouse.down(); await p.mouse.move(bb.x + cellPx*8.5, bb.y + cellPx*5.5, { steps: 8 }); await p.mouse.up(); await settled(p);
  ok(await ev(()=>['5,5','6,5','7,5','8,5'].every(k=>BattleMap.state().light[k]==='dark')), 'dragging the brush paints a row of dark squares', await ev(()=>JSON.stringify(BattleMap.state().light)));
  await ev(()=>BattleMap.setBrush(''));
  // per-creature setting beats the map
  await ev((g)=>Light.set(g, 'bright'), gid);
  ok(await ev((g)=>Light.level(g) === 'bright', gid), 'a card setting overrides the painted square');
  await p.screenshot({ path: TMP('light1.png') });
  // saved
  await ev(()=>saveNow()); await p.reload(); await settled(p);
  ok(await ev(()=>Object.keys(BattleMap.state().light).length === 5 && P.light && P.light.scene === 'bright'), 'painted light and settings kept after reload');
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
