// Run 4 fixes, played with the sheet and engine.html open side by side (real storage events).
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+file+' '+m.text()); }); p.on('dialog', d => d.accept()); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}?packs=all`); return p; };
 
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(()=>localStorage.clear()); await sh.reload(); await settled.all(b);
  const ev = (f, ...a) => sh.evaluate(f, ...a);
  const answer = async () => { for (let i=0;i<10;i++){ await settled.all(b); const o = await ev(()=>$('modalOverlay').style.display==='flex'); if(!o) continue;
     await ev(()=>{ if($('asiOk')){ $('asiOk').click(); return; } const c=document.querySelector('.modal-choice-btn'); if(c){c.click();return;} const cbs=[...document.querySelectorAll('.skill-modal-cb')].filter(c=>!c.disabled); if(cbs.length){ const n=parseInt(document.querySelector('#modalContent strong').textContent)||1; cbs.slice(0,n).forEach(c=>c.click()); $('btnConfirmSkills').click(); return;} }); } };
  // a level 3 cleric and an ally
  await ev(() => { $('charName').value='Mira'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[10,12,14,8,16,12][i]); $('charClass').value='Cleric'; handleClassChange(); });
  let s = ev(()=>syncFeatures()); await answer(); await s;
  s = ev(()=>{ $('charLevelNum').value=3; return handleLevelChange(); }); await answer(); await s; await settled.all(b);
  await ev(()=>{ const ov=$('modalOverlay'); if (ov.style.display==='flex') closeModal(); addAlly(); }); await settled.all(b);
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); $('charName').value='Bram'; $('charClass').value='Fighter'; handleClassChange(); }); s = ev(()=>syncFeatures()); await answer(); await s;
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); switchMember('pc-1'); saveNow(); });
  // the campaign in engine.html, with the party from the sheet
  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  await ee(()=>{ run({ type: 'loadModule' }); addMyCharacter(); run({ type: 'useScenePack', module: 'skt', site: 'nightstone', go: true }); run({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.towers', force: true }); run({ type: 'giveItem', item: 'Potion of Healing', to: 'pc-1' }); });
  await settled.all(b);
  ok(await ev(()=>P.campaignModule==='sandbox' && P.campaignRev>0), 'sheet linked to the campaign', await ev(()=>JSON.stringify([P.campaignModule,P.campaignRev])));
  const pot = await ev(()=>{ const i=(S.inventory||[]).find(i=>i.campaign); return i ? { id:i.id, uid:i.campaign, name:i.name } : null; });
  ok(!!pot, 'the campaign potion is on the sheet', JSON.stringify(pot));
  // HIGH 2: senses, size and kind of loaded foes
  await ev(()=>{ showTab('play'); Battle.loadEncounter('pack.skt.ns.larv-snokk'); });
  const foes = await ev(()=>S.enemies.map(e=>({ n:e.name, slug:e.slug, senses:Light.senses(e), type:e.type })));
  ok(foes.length===2 && foes.every(f=>/darkvision/i.test(f.senses)), 'campaign goblins have Darkvision', JSON.stringify(foes));
  ok(await ev(()=>{ const e={ id: 99991, name:'G', monster:'srd:goblin-warrior' }; S.enemies.push(e); const v=Light.senses(e); S.enemies.pop(); return /darkvision/i.test(v); }), 'an "srd:" monster id still finds its senses');
  // night: a goblin attacks the cleric (no darkvision) with plain Advantage; the cleric attacks at Disadvantage
  const night = await ev(()=>{ Light.setScene('dark'); const e=S.enemies[0]; const d=$('charSenses'); const old=d.value; d.value='';
    const foe = SRDEngine.rules.d20Modifiers('attack', { id:e.id, conditions:{}, ...Light.of(e) }, { target:{ id:'pc-1', conditions:{}, ...Light.of('pc-1') }, within5:true, reasons:[] });
    const mine = SRDEngine.rules.d20Modifiers('attack', { id:'pc-1', conditions:{}, ...Light.of('pc-1') }, { target:{ id:e.id, conditions:{}, ...Light.of(e) }, within5:true, reasons:[] });
    d.value=old; return { foe: foe.mode, mine: mine.mode, why: (foe.adv||[]).concat(foe.dis||[]).join(',') }; });
  ok(night.foe==='adv' && night.mine==='dis', 'at night a goblin (Darkvision) has plain Advantage on a hero who cannot see it, and the hero has Disadvantage', JSON.stringify(night));
  // an Invisible Stalker is Invisible; a creature the pack calls fearless stays fearless
  await ev(()=>Light.setScene('bright'));
  // HIGH 1: spend things in the fight
  await ev(()=>{ startCombat(); clearTimeout(autoTimer); });
  const before = await ev((id)=>{ if (P.activeId !== 'pc-1') switchMember('pc-1'); S.spellSlots[1].used = 2; const t = S.trackers.find(t=>parseInt(t.max)>0); t.used = (parseInt(t.used)||0) + 1; $('charHP').value = parseInt($('charMaxHP').value) - 4; useInventoryItem(id); $('charHP').value = parseInt($('charMaxHP').value) - 4;
    const r = { slot: S.spellSlots[1].used, tracker: t.name, used: t.used, hp: parseInt($('charHP').value), potionGone: !S.inventory.some(i=>i.id===id) }; S.enemies.forEach(e=>e.hp=0); endCombat(); return r; }, pot.id);
  ok(before.potionGone, 'drinking the potion in the fight removes it from the sheet');
  await settled.all(b);
  const after = await ev((name)=>{ if (P.activeId !== 'pc-1') switchMember('pc-1'); return { slot: S.spellSlots[1].used, used: S.trackers.find(t=>t.name===name).used, hp: parseInt($('charHP').value), potion: S.inventory.some(i=>i.campaign), hold: !!P.fightHold, usedItems: (P.usedItems||[]).length }; }, before.tracker);
  ok(after.slot===2, 'spell slots spent in the fight stay spent after the sync', JSON.stringify(after));
  ok(after.used===before.used, `${before.tracker} spent in the fight stays spent`);
  ok(after.hp===before.hp, 'HP after the fight is kept', after.hp+' vs '+before.hp);
  ok(!after.potion, 'the drunk potion does not come back');
  ok(!after.hold, 'the after-fight hold is released');
  const camp = await ee((name)=>{ const c = game.getCreature('pc-1'); const st = game.view(); const key = SRDEngine.trackerKey(name); return { slot: c.slots[1].used, res: c.resources[key] ? c.resources[key].used : 'none', hp: c.hp, items: ((st.campaign.world||{}).items||[]).map(i=>i.name), enc: st.campaign.encounters['pack.skt.ns.larv-snokk'] }; }, before.tracker);
  ok(camp.enc==='defeated', 'the campaign took the fight', camp.enc);
  ok(camp.slot===2, 'the campaign has the spent spell slots', JSON.stringify(camp));
  ok(camp.res==='none' || camp.res===before.used, 'the campaign has the spent feature use');
  ok(camp.hp===before.hp, 'the campaign has the HP');
  ok(!camp.items.some(n=>/potion/i.test(n)), 'the potion left the party items', camp.items.join(','));
  // a later campaign change still reaches the sheet (the hold does not stick)
  await ee(()=>{ const c = game.getCreature('pc-1'); run({ type: 'damage', target: 'pc-1', amount: 3 }); });
  await settled.all(b);
  ok(await ev((hp)=>parseInt($('charHP').value)===hp-3 || parseInt($('charHP').value)<hp, before.hp), 'campaign damage after the fight reaches the sheet', await ev(()=>$('charHP').value));
  ok(await ev(()=>S.spellSlots[1].used===2), 'and the slots are still spent');
  // MEDIUM: a party long rest moves the campaign clock once
  const t0 = await ee(()=>game.view().time);
  await ev(()=>partyLongRest()); await settled.all(b);
  const t1 = await ee(()=>game.view().time);
  ok(t1 - t0 === 8*3600, 'a party long rest on the sheet is 8 hours in the campaign', (t1-t0)/3600+' h');
  ok(await ee(()=>game.getCreature('pc-1').slots[1].used===0), 'the campaign rested too');
  const t2 = await ee(()=>game.view().time);
  s = ev(()=>partyShortRest()); for (let i=0;i<4;i++){ await settled.all(b); await ev(()=>{ const d=$('srDone'); if (d) d.click(); }); } await s; await settled.all(b);
  const t3 = await ee(()=>game.view().time);
  ok(t3 - t2 === 3600, 'a party short rest is 1 hour in the campaign', (t3-t2)/3600+' h');
  // MEDIUM: new spell slot levels after a sheet level-up reach the campaign
  s = ev(()=>{ $('charLevelNum').value=5; return handleLevelChange(); }); await answer(); await s; await settled.all(b);
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); saveNow(); }); await settled.all(b);
  const sl = await ee(()=>{ const c = game.getCreature('pc-1'); return { l3: c.slots[3] ? c.slots[3].max : 0, lvl: c.level }; });
  ok(sl.l3 > 0, 'level 3 spell slots reach the campaign after the sheet level-up', JSON.stringify(sl));
  // MEDIUM: a reloaded survivor keeps "fearless" (from the pack), and the Invisible Stalker is Invisible
  const extra = await ev(()=>{
    const res = {}; const pack = SRDEngine.MODULES.skt;
    const sceneOf = id => pack.scenes.find(sc => (sc.encounters||[]).some(e => e.id === id)).id;
    const siteOf = id => SRDEngine.scenePack(pack).sites.find(x => x.scenes.some(sc => sc.id === id)).key;
    const load = (enc0, strip) => { const g = SRDEngine.createGame({ seed: 't2' }); g.dispatch({ type: 'loadModule' }); const enc = 'pack.skt.' + enc0;
      g.dispatch({ type: 'useScenePack', module: 'skt', site: siteOf(sceneOf(enc0)) }); g.dispatch({ type: 'goTo', scene: 'pack.skt.' + sceneOf(enc0), force: true });
      const g2 = SRDEngine.createGame({ state: g.getState() }); const r = g2.dispatch({ type: 'startEncounter', encounter: enc }); const st2 = g2.getState(); if (strip) Object.values(st2.creatures).forEach(c => { delete c.fearless; });
      localStorage.setItem('soloDndEngineGame', JSON.stringify(st2)); S.enemies = []; return r.ok ? Battle.loadEncounter(enc) : r.error; };
    res.w = load('ns.worgs', true); res.worgs = S.enemies.map(e => !!e.fearless);
    res.c = load('tw.cult', false); const st = S.enemies.find(e => /stalker/i.test(e.name)); res.stalker = st ? Object.keys(st.conditions) : null;
    if (st) { const m = SRDEngine.rules.d20Modifiers('attack', { id:'pc-1', conditions:{} }, { target:{ id: st.id, name: st.name, conditions: rulesConds(st.conditions) }, within5:true, reasons:[] }); res.mode = m.mode; }
    S.enemies = []; P.campaignEncounter = null; return res; });
  ok(extra.w === true && extra.worgs.length === 2 && extra.worgs.every(Boolean), 'reloaded worgs that lost the flag are fearless again', JSON.stringify(extra));
  ok(extra.stalker && extra.stalker.includes('invisible') && extra.mode === 'dis', 'the Invisible Stalker is Invisible: attacks against it have Disadvantage', JSON.stringify(extra.stalker)+' '+extra.mode);
  // MEDIUM: Sleep has its second save, and damage wakes the sleeper
  await ev(()=>{ localStorage.removeItem('soloDndEngineGame'); if (P.activeId !== 'pc-1') switchMember('pc-1'); S.enemies = []; S.spells.push({ id: 4242, name: 'Sleep', level: '1', prepared: true }); S.spellSlots[1].used = 0;
    $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=3; addEnemy(); S.enemies.forEach(e=>{ e.saveBonuses = { wis: -30 }; e.hp = e.maxHp = 40; });
    startCombat(); clearTimeout(autoTimer); P.autoMonsters = false; const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn = i; if (P.activeId !== 'pc-1') switchMember('pc-1'); });
  await ev(()=>Battle.castUI(4242)); await settled.all(b);
  await ev(()=>{ S.enemies.forEach(e=>Battle.pick(e.id)); }); await settled.all(b); await ev(()=>{ if (Battle.armed) Battle.castPicked(); }); await settled.all(b);
  ok(await ev(()=>S.enemies.every(e=>e.conditions.incapacitated && e.spellSave && e.spellSave.mode==='sleep')), 'Sleep: failed targets are Incapacitated first', await ev(()=>JSON.stringify(S.enemies.map(e=>Object.keys(e.conditions)))));
  const sl2 = await ev(()=>{ clearTimeout(autoTimer); const [a,b,c] = S.enemies; b.saveBonuses = { wis: 40 };
    const endTurnOf = e => { S.combat.turn = S.combat.order.findIndex(o=>o.id===e.id); nextTurn(); clearTimeout(autoTimer); };
    endTurnOf(a); endTurnOf(b);
    const r = { a: Object.keys(a.conditions), b: Object.keys(b.conditions), conc: (concentrationOf => concentrationOf)(JSON.stringify((memberById('pc-1').id===P.activeId ? S.concentration : memberById('pc-1').data.concentration)||null)) };
    if (P.activeId !== 'pc-1') switchMember('pc-1');
    r.msg = damageEnemy(a, 1); r.a2 = Object.keys(a.conditions); r.msg2 = damageEnemy(c, 1); r.c2 = Object.keys(c.conditions); return r; });
  ok(sl2.a.includes('unconscious') && !sl2.a.includes('incapacitated'), 'Sleep: a second failed save at the end of its turn makes it Unconscious', JSON.stringify(sl2.a));
  ok(!sl2.b.length, 'Sleep: a second save that succeeds ends it', JSON.stringify(sl2.b));
  ok(sl2.a2.join() === 'prone' && /jolted/.test(sl2.msg) && !sl2.c2.length, 'Sleep: 1 damage wakes the sleeper (either stage); one who was Unconscious is still Prone', sl2.msg);
  await ev(()=>{ S.enemies.forEach(e=>e.hp=0); endCombat(); });
  // MEDIUM: Paladin always-prepared spells (Divine Smite at 2, oath spells when the oath is chosen at 3, Find Steed at 5)
  await ev(()=>{ addAlly(); }); await settled.all(b);
  await ev(()=>{ if ($('modalOverlay').style.display==='flex') closeModal(); $('charName').value='Aldric'; ABILS.forEach((a,i)=>$(`stat${cap(a)}`).value=[16,10,14,8,12,15][i]); $('charClass').value='Paladin'; handleClassChange(); });
  s = ev(()=>syncFeatures()); await answer(); await s;
  const closeAll = async () => { for (let i=0;i<6;i++){ await settled.all(b); await ev(()=>{ if ($('modalOverlay').style.display==='flex') { const c=document.querySelector('.modal-choice-btn'); if (c) c.click(); else if ($('asiOk')) $('asiOk').click(); else closeModal(); } const bw=document.querySelector('#builder .bld-win.picker'); if (bw) Builder.close(); }); } };
  const lvl = async n => { const pr = ev((n)=>{ $('charLevelNum').value=n; return handleLevelChange(); }, n); await answer(); await pr; await closeAll(); };
  await lvl(2);
  const pal2 = await ev(()=>({ smite: S.spells.filter(x=>x.name==='Divine Smite').map(x=>!!x.always), needs: Builder.spellNeeds() }));
  ok(pal2.smite.length===1 && pal2.smite[0] && pal2.needs.pc - pal2.needs.haveP === pal2.needs.pc, 'Paladin 2: Divine Smite is always prepared and uses no prepared pick', JSON.stringify(pal2));
  await lvl(3);
  const pal3 = await ev(()=>({ sub: $('charSubclass').value, always: S.spells.filter(x=>x.always).map(x=>x.name) }));
  ok(pal3.sub==='Oath of Devotion' ? ['Protection from Evil and Good','Shield of Faith'].every(n=>pal3.always.includes(n)) : false, 'Paladin 3: oath spells are on the sheet as soon as the oath is chosen', JSON.stringify(pal3));
  await ev(()=>{ S.spells.push({ id: newId(), name: 'Find Steed', slug: 'find-steed', level: '2', src: 'class' }); }); await lvl(4); await lvl(5);
  const pal5 = await ev(()=>({ steed: S.spells.filter(x=>x.name==='Find Steed').map(x=>!!x.always), n: Builder.spellNeeds() }));
  ok(pal5.steed.length===1 && pal5.steed[0], 'Paladin 5: Find Steed is always prepared (a prepared copy is converted, not doubled)', JSON.stringify(pal5));
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
