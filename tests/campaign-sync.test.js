// Sheet side of the campaign sync, plus report and foe fixes.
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
  // a level 3 cleric
  await ev(() => { $('charName').value='Mira'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[10,12,14,8,16,12][i]); $('charClass').value='Cleric'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(); await s;
  s = ev(()=>{ $('charLevelNum').value=3; return handleLevelChange(); }); await answer(); await s; await settled(p);
  await ev(()=>{ const ov=$('modalOverlay'); if (ov.style.display==='flex') closeModal(); saveNow(); });
  ok(await ev(()=>!!window.CampaignSync), 'sync layer loaded');
  // (A) campaign publishes: sheet takes HP, slot use, condition, gold, an item
  const pub = (rev, extra={}) => ev(([rev, extra]) => {
    const hpMax = parseInt($('charMaxHP').value);
    const o = Object.assign({ module: 'skt', time: 3600, rev, seq: 2, at: Date.now(), gold: 15, items: [{ uid: 'it1', name: 'Potion of Healing', holder: 'pc-1' }],
      ledger: [{ seq: 1, gold: 15 }, { seq: 2, add: { uid: 'it1', name: 'Potion of Healing', holder: 'pc-1' } }],
      members: { 'pc-1': { name: 'Mira', hp: hpMax - 7, tempHp: 0, hitDiceUsed: 1, slots: { 1: 2 }, uses: {}, conditions: { poisoned: { source: 'campaign' } }, deathSaves: { successes: 0, failures: 0 }, exhaustion: 0 } } }, extra);
    localStorage.setItem('soloDndCampaignParty', JSON.stringify(o)); return o;
  }, [rev, extra]);
  await pub(1);
  await ev(()=>{ P.campaignModule = 'skt'; P.campaignRev = 0; P.campaignSeq = 0; });   // linked, nothing applied yet
  await ev(()=>CampaignSync.sync('test')); await settled(p);
  ok(await ev(()=>parseInt($('charHP').value) === parseInt($('charMaxHP').value) - 7), 'campaign HP shown on the sheet', await ev(()=>$('charHP').value+'/'+$('charMaxHP').value));
  ok(await ev(()=>S.spellSlots[1].used === 2), 'campaign spell slot use shown');
  ok(await ev(()=>!!S.conditions.poisoned), 'campaign condition shown');
  ok(await ev(()=>P.campaignRev === 1 && P.campaignModule === 'skt'), 'P.campaignRev and module recorded');
  ok(await ev(()=>(parseFloat(memberById('pc-1').data.currency.gp)||0) >= 15 && memberById('pc-1').data.inventory.some(i=>i.campaign==='it1')), 'loot ledger: gold and the potion added');
  ok(await ev(()=>JSON.parse(localStorage.getItem('soloDndParty')).campaignRev === 1), 'saved after syncing');
  // same rev again: nothing happens
  ok(await ev(()=>CampaignSync.sync('again') === false), 'nothing to do when already caught up');
  // reload: sync on load picks up a newer rev
  await pub(2, { members: { 'pc-1': { name: 'Mira', hp: 5, tempHp: 0, hitDiceUsed: 1, slots: { 1: 1 }, uses: {}, conditions: {}, deathSaves: {successes:0,failures:0}, exhaustion: 0 } } });
  await p.reload(); await settled(p);
  ok(await ev(()=>$('charHP').value === '5' && P.campaignRev === 2), 'on load the sheet catches up with the campaign', await ev(()=>$('charHP').value + ' rev ' + P.campaignRev));
  // storage event from another tab
  await ev(()=>{ const o = JSON.parse(localStorage.getItem('soloDndCampaignParty')); o.rev = 3; o.members['pc-1'].hp = 9; localStorage.setItem('soloDndCampaignParty', JSON.stringify(o)); window.dispatchEvent(new StorageEvent('storage', { key: 'soloDndCampaignParty' })); }); await settled(p);
  ok(await ev(()=>$('charHP').value === '9'), 'storage event from engine.html syncs the sheet');
  // nothing during a fight; catches up after
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); startCombat(); clearTimeout(autoTimer); });
  await ev(()=>{ const o = JSON.parse(localStorage.getItem('soloDndCampaignParty')); o.rev = 4; o.members['pc-1'].hp = 11; localStorage.setItem('soloDndCampaignParty', JSON.stringify(o)); CampaignSync.sync('fight'); });
  ok(await ev(()=>$('charHP').value === '9' && CampaignSync.pending()), 'no sync during a fight');
  // (C) surrendered foe stays in the report
  await ev(()=>{ const e = S.enemies[0]; SoloDM.leaveFight(e, 'captive'); });
  const rep = await ev(()=>JSON.stringify(Battle.combatReport().enemies.map(e=>({n:e.name, s:e.surrendered, f:e.fled}))));
  ok(/"s":true/.test(rep), 'a surrendered foe stays in the fight report, flagged', rep);
  await ev(()=>endCombat()); await settled(p);
  ok(await ev(()=>$('charHP').value === '11'), 'after the fight the sheet catches up', await ev(()=>$('charHP').value));
  // time: Spiritual Weapon (concentration) ends when an hour passes in the campaign
  await ev(()=>{ S.concentration = { spell: 'Spiritual Weapon', rounds: 10, conds: [] }; S.effects = [{ name: 'Bless', rounds: 10, mods: { attackBonusDice: '1d4' } }]; saveNow(); });
  await ev(()=>{ const o = JSON.parse(localStorage.getItem('soloDndCampaignParty')); o.rev = 5; o.time += 3600; localStorage.setItem('soloDndCampaignParty', JSON.stringify(o)); CampaignSync.sync('time'); }); await settled(p);
  ok(await ev(()=>!S.concentration && !(S.effects||[]).length), 'an hour of campaign time ends Concentration and timed effects', await logs(2));
  // sheet short rest ends Spiritual Weapon too
  await ev(()=>{ S.concentration = { spell: 'Spiritual Weapon', rounds: 10, conds: [] }; });
  s = ev(()=>takeShortRest()); await settled(p); await ev(()=>$('srDone').click()); await s; await settled(p);
  ok(await ev(()=>!S.concentration), 'sheet short rest ends Spiritual Weapon');
  // (B) rests reach the campaign
  ok(await ev(()=>P.lastRest && P.lastRest.kind === 'short' && P.lastRest.ids.includes('pc-1') && JSON.parse(localStorage.getItem('soloDndParty')).lastRest.kind === 'short'), 'short rest sets and saves P.lastRest', await ev(()=>JSON.stringify(P.lastRest)));
  await ev(()=>{ S.conditions.prone = { source: 'manual' }; S.conditions.unconscious = { source: 'manual' }; takeLongRest(); });
  ok(await ev(()=>P.lastRest.kind === 'long' && !S.conditions.prone && !S.conditions.unconscious), 'long rest sets P.lastRest and clears Unconscious and Prone');
  // level-up clears Prone
  await ev(()=>{ S.conditions.prone = { source: 'manual' }; }); s = ev(()=>{ $('charLevelNum').value=4; return handleLevelChange(); }); await answer(); await s; await settled(p);
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); });
  ok(await ev(()=>!S.conditions.prone), 'level-up clears Prone');
  // (F) foes: fuzzy name, unknown name, rename/edit, custom attack
  await ev(()=>{ S.enemies = []; $('newEnemyName').value='Wolf'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); startCombat(); clearTimeout(autoTimer); }); await settled(p);
  await ev(()=>{ $('btFoeName').value = 'goblin'; $('btFoeCount').value = 1; Battle.addFoe(); }); await settled(p);
  ok(await ev(()=>S.enemies.some(e=>(e.slug||e.monster) && /Goblin/.test(e.name))), 'a near name ("goblin") uses the closest stat block', await ev(()=>S.enemies.map(e=>e.name).join(',')));
  await ev(()=>{ $('btFoeName').value = 'Zorbling'; $('btFoeCount').value = 1; Battle.addFoe(); }); await settled(p);
  const cid = await ev(()=>S.enemies.find(e=>/Zorbling/.test(e.name)).id);
  ok(await ev((id)=>Battle.expanded[id] && !!document.querySelector(`#btfa-dmg-${id}`), cid), 'an unknown name opens the foe editor with an Add attack row');
  await ev((id)=>{ Battle.editFoe(id, 'name', 'Zorb Acolyte'); Battle.editFoe(id, 'ac', 13); Battle.editFoe(id, 'maxHp', 22); $(`btfa-hit-${id}`).value = 4; $(`btfa-dmg-${id}`).value = '1d8+2 slashing'; Battle.addFoeAttack(id); }, cid); await settled(p);
  ok(await ev((id)=>{ const e = S.enemies.find(x=>x.id===id); return e.name==='Zorb Acolyte' && e.ac===13 && e.maxHp===22 && e.hp===22 && e.attacks[0].toHit===4 && e.attacks[0].damage[0].dice==='1d8+2'; }, cid), 'renamed, AC and HP set, custom attack added', await ev((id)=>JSON.stringify(S.enemies.find(x=>x.id===id)).slice(0,200), cid));
  // (D) a fearless foe never flees (Toolbox AI says flee)
  const fr = await ev(async ()=>{ const e = S.enemies.find(x=>/Wolf/.test(x.name)); e.fearless = true; e.dist = 5; const n0 = document.querySelectorAll('.log-entry').length; const solo = SoloDM.solo; const orig = solo.monsterTurn;
    solo.monsterTurn = (c) => ({ action: 'flee', text: c.name + ' flees!' });
    S.combat.turn = S.combat.order.findIndex(o=>o.id===e.id); autoMonsterTurn(e); solo.monsterTurn = orig; clearTimeout(autoTimer);
    await settled(); return { still: S.enemies.includes(e), log: (all => all.slice(Math.min(n0, Math.max(0, all.length - 30))))([...document.querySelectorAll('.log-entry')]).map(x=>x.innerText).join(' // ') }; });
  ok(fr.still && /fearless/.test(fr.log), 'a fearless foe fights on instead of fleeing', fr.log.slice(0,400));
  await ev(()=>endCombat());
  // Bless with one party member: the first click casts
  await ev(()=>{ if (!S.spells.some(x=>x.name==='Bless')) { S.spells.push({ id: 777, name: 'Bless', level: '1', prepared: true }); } S.spellSlots[1].used = 0; });
  await ev(() => { S.enemies = []; $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); }); await settled(p);
  const bid = await ev(()=>S.spells.find(x=>x.name==='Bless').id);
  await ev((id)=>Battle.castUI(id), bid); await settled(p);
  await ev(()=>Battle.pick('pc-1')); await settled(p);
  ok(await ev(()=>!Battle.armed && (S.effects||[]).some(e=>e.name==='Bless')), 'Bless on a party of one casts on the first click', await logs(1));
  await ev(()=>endCombat());
  // out of combat with two members: a picker
  await ev(()=>{ addAlly(); }); await settled(p); await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); switchMember('pc-1'); S.spellSlots[1].used = 0; S.effects = []; });
  await ev((id)=>castSpell(id), bid); await settled(p);
  ok(await ev(()=>document.querySelectorAll('#modalContent .ally-pick').length === 2), 'out of combat, Bless asks who gets it');
  await ev(()=>$('allyPickGo').click()); await settled(p);
  ok(await ev(()=>(memberById(P.members[1].id).data.effects||[]).some(e=>e.name==='Bless') || /Bless/.test([...document.querySelectorAll('.log-entry')].slice(-1)[0].innerText)), 'Bless cast on the picked members', await logs(1));
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
