// Concentration breaking (2024 rules, js/spellcast.js and js/monsters.js):
//   1. a hero's Concentration ends when the hero is Incapacitated, Paralyzed, Stunned, Unconscious or Petrified, or typed to 0 HP
//   2. a monster's Hold Person on a hero ends that hero's Concentration
//   3. a damaged monster rolls a CON save (DC 10 or half the damage, up to 30); a failure ends its spell and frees the hero
//   4. a monster's Concentration ends when it is Incapacitated, drops to 0 HP or casts another Concentration spell
//   node tests/concentration-break.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    window.TT = {}; TT.drawn = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // Battle.render() draws on an animation frame: wait for it
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] });
    TT.make = async (name, cls, lvl) => {
      if (S.combat.active) endCombat();
      S.enemies = []; applyCharData(TT.hero(name, cls, lvl));
      const t = TT.answer();
      await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 30000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = []; S.effects = []; S.spells = [];
    };
    TT.foe = (name, o) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; Object.assign(e, o || {}); return e; };
    TT.rnd0 = Math.random;
    TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };       // 0.999: every die rolls its highest, 0.001: every die rolls a 1
    TT.seq = (list, rest = 0.999) => { let k = 0; Math.random = () => (k < list.length ? (list[k++] - 0.5) / 20 : rest); };   // the next d20s, then `rest`
    TT.turnTo = id => { clearTimeout(autoTimer); for (let i = 0; i < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); i++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.hp = () => parseInt($('charHP').value);
    TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.mark = () => $('log').children.length;
    TT.conds = () => Object.keys(S.conditions).sort().join(',');
    // a fight against the named monsters at a distance, the DM rolling for them; lands on the first monster's turn
    TT.fight = (names, dist = 5, o = {}) => {
      if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; $('charHP').value = $('charMaxHP').value; $('charTempHP').value = 0;
      P.autoMonsters = false; if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      const es = names.map((n, i) => TT.foe(n, Object.assign({ fearless: true }, o)));
      TT.rig(null); startCombat(); es.forEach(e => { e.dist = dist; }); clearTimeout(autoTimer);
      TT.turnTo(es[0].id);
      return es;
    };
  });

  await ev(() => TT.make('Ana Vell', 'Wizard', 5));
  // ---------- 1. a hero's Concentration ends when the hero is Incapacitated ----------
  let r = await ev(() => {
    const out = {}; const me = P.activeId;
    const conc = () => { S.concentration = { spell: 'Bless', rounds: 10, conds: [] }; S.effects = [{ name: 'Bless', mods: { attackBonusDice: '1d4' }, source: me, conc: true, rounds: null }]; };
    ['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified'].forEach(k => {
      S.conditions = {}; conc(); const m0 = TT.mark(); setCondition(k, true, 'manual');
      out[k] = { gone: S.concentration === null, eff: S.effects.length, log: TT.log(m0) };
    });
    out.keep = ['prone', 'poisoned', 'restrained', 'grappled', 'frightened', 'blinded'].filter(k => { S.conditions = {}; conc(); setCondition(k, true, 'manual'); return !!S.concentration; });
    // removing a condition never ends it
    S.conditions = { stunned: { source: 'manual' } }; conc(); setCondition('stunned', false); out.offKeeps = !!S.concentration;
    // HP typed down to 0
    S.conditions = {}; conc(); const m1 = TT.mark(); $('charHP').value = 0; hpChanged(); out.zero = { gone: S.concentration === null, log: TT.log(m1) };
    $('charHP').value = $('charMaxHP').value; hpChanged(); S.conditions = {}; S.concentration = null; S.effects = [];
    return out;
  });
  ['incapacitated', 'paralyzed', 'stunned', 'unconscious', 'petrified'].forEach(k => ok(r[k].gone && r[k].eff === 0 && new RegExp(`Bless\\*?\\*? ends \\(${k}\\)`, 'i').test(r[k].log), `a hero's Concentration ends when ${k}`, r[k]));
  ok(r.keep.length === 6, 'Prone, Poisoned, Restrained, Grappled, Frightened, Blinded do not end it', r.keep);
  ok(r.offKeeps, 'taking a condition off does not end Concentration');
  ok(r.zero.gone && /0 HP/.test(r.zero.log), 'HP set to 0 by hand ends Concentration (dropped to 0 HP)', r.zero.log);

  // ---------- 2. a monster's Hold Person ends the hero's own Concentration ----------
  r = await ev(() => {
    const out = {}; let [e] = TT.fight(['Cultist Fanatic'], 30);
    S.concentration = { spell: 'Bless', rounds: 10, conds: [] };
    TT.seq([2], 0.5); Monsters.use(e.id, 'Hold Person', [P.activeId]);
    out.held = TT.conds(); out.pcConc = S.concentration; out.foeConc = e.conc && e.conc.spell;
    TT.rig(null); return out;
  });
  ok(r.held === 'paralyzed' && r.pcConc === null, "the hero Paralyzed by a monster's Hold Person loses Concentration", r);
  ok(r.foeConc === 'Hold Person', 'the monster now concentrates on Hold Person', r.foeConc);

  // ---------- 3. a monster rolls a Concentration save when damaged ----------
  const hold = () => { let [e] = TT.fight(['Cultist Fanatic'], 30); e.hp = e.maxHp = 300; TT.seq([2], 0.5); Monsters.use(e.id, 'Hold Person', [P.activeId]); TT.rig(null); return e; };
  r = await ev(new Function(`const hold = ${hold.toString()};
    const out = {};
    let e = hold(); out.held0 = TT.conds();
    // fail: d20 of 1, 40 damage -> DC 20
    TT.seq([1], 0.5); let m0 = TT.mark(); logMsg(damageEnemy(e, 40)); out.fail = { log: TT.log(m0), conds: TT.conds(), conc: e.conc || null };
    e = hold();
    // success: d20 of 20, 6 damage -> DC 10
    TT.seq([20], 0.5); m0 = TT.mark(); logMsg(damageEnemy(e, 6)); out.ok = { log: TT.log(m0), conds: TT.conds(), conc: (e.conc || {}).spell };
    // huge damage: DC caps at 30
    TT.seq([20], 0.5); m0 = TT.mark(); logMsg(damageEnemy(e, 100)); out.cap = TT.log(m0);
    TT.rig(null); return out;`));
  ok(r.held0 === 'paralyzed', 'set-up: the hero is Paralyzed by Hold Person', r.held0);
  ok(/Concentration \(Hold Person\)/.test(r.fail.log) && /DC 20/.test(r.fail.log) && /Hold Person\*?\*? ends \(failed save\)/.test(r.fail.log) && r.fail.conds === '' && r.fail.conc === null,
    'a failed CON save (DC half of 40 = 20) ends the monster Hold Person and frees the hero', r.fail);
  ok(/DC 10/.test(r.ok.log) && /kept/.test(r.ok.log) && r.ok.conds === 'paralyzed' && r.ok.conc === 'Hold Person', 'a made save (DC 10 minimum) keeps it', r.ok);
  ok(/DC 30/.test(r.cap), 'the DC is at most 30', r.cap);

  // ---------- 4. a monster's Concentration ends when it is Incapacitated, drops, or casts another ----------
  r = await ev(new Function(`const hold = ${hold.toString()};
    const out = {};
    let e = hold(); setEnemyCondition(e.id, 'stunned', true, P.activeId); out.stun = { conds: TT.conds(), conc: e.conc || null };
    e = hold(); damageEnemy(e, e.hp); out.dead = { conds: TT.conds(), conc: e.conc || null };
    e = hold(); e.conc = { spell: 'Hold Person' }; const m0 = TT.mark(); e.conc = { spell: 'Bless' }; e.uses = {}; delete e._atk; TT.seq([2], 0.5); Monsters.use(e.id, 'Hold Person', [P.activeId]); TT.rig(null);
    out.recast = { log: TT.log(m0), conc: (e.conc || {}).spell, conds: TT.conds() };
    // a save from before this change (no e.conc on the monster): the condition stays while the monster lives
    e = hold(); delete e.conc; Monsters.sweep(); out.old = TT.conds();
    endCombat(); S.enemies = []; S.conditions = {}; return out;`));
  ok(r.stun.conds === '' && r.stun.conc === null, 'a Stunned monster loses Concentration: the hero is no longer Paralyzed', r.stun);
  ok(r.dead.conds === '' && r.dead.conc === null, 'a monster at 0 HP loses Concentration', r.dead);
  ok(/Bless\*?\*? ends \(casting Hold Person\)/.test(r.recast.log) && r.recast.conc === 'Hold Person', 'casting a new Concentration spell ends the old one', r.recast);
  ok(r.old === 'paralyzed', 'an older save without the monster Concentration record keeps its condition', r.old);
  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
