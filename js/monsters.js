// ============================================================
// MONSTER ABILITIES (js/monsters.js)
// What a stat block does besides a plain attack roll, in the Battle view:
//   * save abilities (Fire Breath, Frightful Presence, Petrifying Gaze...): the heroes in the area roll the save with
//     everything their sheet gives them, take the damage (half on a success when the stat block says so) and get the conditions;
//   * Recharge X-6 and N/Day: a used ability is spent, and a Recharge ability rolls its d6 at the start of the monster's turn;
//   * what an attack does when it hits (Grappled with its escape DC, Prone, Poisoned, a save against paralysis...);
//   * how long those conditions last: until the end of the hero's next turn, until the start of the monster's next turn,
//     a repeated save at the end of each turn, "second failure" effects (Petrified), and conditions that end with the grapple;
//   * Auto monsters (the sheet's own and DM Mode's) use a ready breath weapon and the abilities their Multiattack names;
//   * Legendary Actions (a pool that refills on the monster's turn, spent right after a hero's turn) and Legendary Resistance;
//   * traits: Pack Tactics, Magic Resistance, Regeneration, damage auras, Stench and fear auras, Death Burst, sunlight, Bloodied Fury;
//   * Spellcasting: the spells of its stat block that make a spell attack, call for a save or send darts (engine/spells.js), At Will or N/Day;
//   * an action to shake an ally awake from magical sleep, for foes (shakeAwake) and for the party (pcActions, autoWake).
// Everything is read from the stat block text (engine/monsters.js, packs), so a pack monster works the same way.
// What can't be worked out from the text is printed in the log as "by hand", never silently dropped.
// ============================================================
(function () {
  'use strict';
  const M = window.Monsters = {};
  const INCAP = ['incapacitated', 'unconscious', 'paralyzed', 'stunned', 'petrified'];
  const CONDS = ['blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];
  const ABIL = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
  const G = n => typeof window[n] === 'function';
  const render = () => { if (window.Battle && Battle.render) Battle.render(); };
  const def = e => { try { return e && e.monster && window.SRDEngine && SRDEngine.lookupMonster ? SRDEngine.lookupMonster(e.monster) : null; } catch (x) { return null; } };
  const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const live = e => e && e.hp > 0 && !e.gone && !e.fled;
  const foe = id => S.enemies.find(x => String(x.id) === String(id));
  const curId = () => (S.combat.active ? (S.combat.order[S.combat.turn] || {}).id : null);
  const condsOf = m => (m.id === P.activeId ? S.conditions : (m.data && m.data.conditions)) || {};
  const hpOf = m => (m.id === P.activeId ? (parseInt($('charHP').value) || 0) : memberHP(m).hp);

  // ------------------------------------------------------------------
  // READING A STAT BLOCK
  // ------------------------------------------------------------------
  const sentences = t => String(t || '').split(/(?<=[.!])\s+(?=[A-Z(])/).map(s => s.trim()).filter(Boolean);
  const TAIL = /^(While |A swallowed|An engulfed|Until the grapple ends|Until th(?:is|e) (?:poison|curse|effect) ends|Whenever |If the cursed|Ability checks made|Hit or Miss|At the start of each|This effect ends|After 1 minute|If the (?:target|\w+) (?:takes|dies|drops) )/;
  const HAND = /pushed|pulled|pulls|pushes|Speed|penalty|Hit Point maximum|can't|cursed|Exhaustion|Disadvantage|Advantage|subtracts|swallow|engulf|attach|transported|teleport|possessed|starts burning|wound|rolls 1d|score decreases|regains|deprived of air|suffocat/i;
  const SKIP_NOTE = /flammable object|is an object|object that isn't|Hit or Miss: [^.]*(?:returns? to|flies back to)|If a Humanoid is slain|rises from|gains the target's memories|immune to this|After 1 minute, it succeeds automatically|ends for the target if it takes damage or a creature within 5 feet of it takes an action to wake it|target repeats the save, ending the effect/i;
  const REPEAT_EACH = /^(?:(?:The|An?)(?: [\w-]+){0,2}? (?:target|creature)|It) repeats the save at the end of each of its turns, ending (?:the effect|it)(?: on itself)? on a success\.?$/i;
  // a run-up: "moved 20+ feet straight toward" (SRD), "moved at least 20 ft straight toward", "moves at least 20 ft in a straight line toward" (packs)
  const CHARGE = /mov(?:ed|es) (?:at least )?(\d+)\+? (?:feet|ft\.?) (?:straight|in a straight line) toward/i;
  // "Until the grapple ends, the target takes 13 (3d6+3) Bludgeoning damage plus 3 (1d6) Acid damage at the start of each of its turns"
  const HELD = /(?:,? and )?(?:(?:the target|it) )?takes \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage(?: plus \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage)? at the start of each of (?:its|the target's) turns/i;
  // An attach ("the cloaker attaches to it", "the stirge attaches to the target"): the hero gets the Attached state (the app's own, not
  // a rules condition) and what comes with it: the conditions the "While" sentence names, which end with it (a Cloaker's Blinded), the
  // damage at the start of each of the monster's or the hero's turns (a Stirge's, a sorrowsworn's, a leech's: drainTick), who it may
  // attack while attached (holdRule, stateOf, attackMods) and how it comes off (the Detach button).
  const ATTACH = /\battaches (?:itself )?to (?:it|the target)\b/i, WHILE_ATT = /^While (?:(?:the [\w -]+?|it) is )?attached(?: to (?:it|the target|a target))?,/i;
  // "the target takes 5 (2d4) Necrotic damage at the start of each of the stirge's turns" (its: the target's, as for a grapple),
  // "at the start of each of its turns, the target takes 6 (1d10+1) Necrotic damage" (its: the monster's)
  const DRAIN1 = /(?:,? and )?(?:the target|it) takes \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage at the start of each of (its|the target's|the [\w -]+?'s) turns/i;
  const DRAIN2 = /(?:,? and )?at the start of each of (its|the [\w -]+?'s) turns, the target takes \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage/i;
  // what it may do while attached ("the stirge can't make Proboscis attacks", "it can't attack", "the darkmantle can attack only the target
  // but has Advantage on its attack rolls", "it can't use Leech again until it detaches"): the app keeps to it, so not a note
  const ATT_RULE = /,? (?:and )?(?:the [\w -]+?|it) (?:can't make [\w' ]+? attacks(?: against other targets)?|can't attack|can attack only the target(?: but has Advantage on its attack rolls)?|can't use [\w' ]+? again until it detaches)(?=[,.]|$)/gi;
  const condNames = s => { const out = []; const re = /\b(?:[Hh]as|[Hh]ave|gains?|give it) the ((?:[A-Z][a-z]+)(?:(?:,? and |, |,? or )[A-Z][a-z]+)*) conditions?/g; let m; while ((m = re.exec(s))) m[1].split(/,? and |, |,? or /).forEach(n => { n = n.toLowerCase(); if (CONDS.includes(n) && !out.includes(n)) out.push(n); }); return out; };
  function untilOf(s) {
    if (/until the end of (?:its|the target's) next turn/i.test(s)) return { when: 'end', of: 'target', turns: 1 };
    if (/until the start of (?:its|the target's) next turn/i.test(s)) return { when: 'start', of: 'target', turns: 1 };
    if (/until the end of (?:its|the target's) (?:current )?turn/i.test(s)) return { when: 'end', of: 'target', turns: 1, now: true };   // Unnerving Gaze: this turn only
    const m = /until the (start|end) of [\w' -]+?'s next turn/i.exec(s); if (m) return { when: m[1].toLowerCase(), of: 'source', turns: 1 };
    if (/for 1 minute/i.test(s)) return { when: 'end', of: 'target', turns: 10 };
    return null;
  }
  // One clause of a stat block ("Failure: ...", or what follows "Hit: ... damage") as data.
  function parseEffect(txt, opts = {}) {
    const out = { damage: [], conds: [], notes: [], escapeDC: 0, hp: null };
    const all = sentences(txt); let tail = false, hpGate = 0;
    const grab = condNames(String(txt || '')).includes('grappled');      // this clause is what grapples: its start-of-turn damage hangs on that condition
    const att = all.some(s => ATTACH.test(s));      // a Cloaker's Attach, a Stirge's Proboscis...
    all.forEach(s => {
      if (att) {
        // the attach itself; the damage split (M.attachShare); "detach itself by spending 5 feet of movement" (✕ on the Attached chip);
        // the detach check (the Detach button): done by the app, so not notes
        if (ATTACH.test(s) && !WHILE_ATT.test(s)) { if (!out.conds.some(c => c.name === 'attached')) out.conds.push({ name: 'attached' }); return; }
        if (/halves the damage it takes[^.]*the target takes the same amount/i.test(s)) { out.share = true; return; }
        if (/can detach itself by (?:spending|using) \d+ (?:feet|ft)/i.test(s) || /moves with the target|^Its Speed becomes 0/i.test(s)) return;      // its own movement
        // "DC 14 Strength (Athletics) check", "DC 13 Strength check" (a Giant Tick's); "...detach the darkmantle from itself": the target only
        const dd = /\baction\b[^.]*\bdetach\b[^.]*\bDC (\d+) Strength( \(Athletics\))? check/i.exec(s);
        if (dd) { out.detachDC = +dd[1]; if (!dd[2]) out.detachStr = true; if (/\bdetach (?:the [\w -]+?|it) from itself\b/i.test(s)) out.detachSelf = true; return; }
        if (/\bcan detach (?:the [\w -]+?|it) as an action\b|\bcan use its action to detach\b/i.test(s)) { out.detachFree = true; return; }      // a Stirge's: no check
        // a Darkmantle's "If ... had Advantage on the attack roll, it covers the target, which has the Blinded condition and is suffocating
        // while the darkmantle is attached in this way": Blinded ends with the attach; the suffocating is told (applyConds)
        if (!WHILE_ATT.test(s) && /\bwhile (?:the [\w -]+?|it) is attached\b/i.test(s)) {
          const gate = /had Advantage on the attack roll/i.test(s) ? { adv: true } : null;      // shortcut: a hero is taken to be Medium or smaller
          condNames(s).forEach(n => { if (!out.conds.some(c => c.name === n)) out.conds.push(Object.assign({ name: n, link: 'attached' }, gate ? { gate } : {})); });
          if (/suffocat/i.test(s)) out.choke = gate || {};
          return;
        }
      }
      // conditions that come with another one ("While Grappled, it has the Restrained condition", "... until the grapple ends")
      const w = /^While (\w+)(?: (?:in )?this way)?,/.exec(s); const wl = w && CONDS.includes(w[1].toLowerCase()) ? w[1].toLowerCase() : /^Until the grapple ends/.test(s) ? 'grappled' : att && WHILE_ATT.test(s) ? 'attached' : null;
      // what a grapple deals at the start of each of the held creature's turns: rolled then (M.tick), so not a note
      const hd = grab && /grapple ends/i.test(s) ? HELD.exec(s) : null;
      if (hd) out.held = [[hd[1], hd[2]], [hd[3], hd[4]]].filter(x => x[0]).map(x => ({ dice: x[0].replace(/\s/g, ''), type: x[1].toLowerCase() }));
      // what an attach deals at the start of each of the monster's or the hero's turns: rolled then (drainTick), so not a note
      const d1 = wl === 'attached' && DRAIN1.exec(s), d2 = wl === 'attached' && !d1 && DRAIN2.exec(s);
      if (d1 || d2) out.drain = { dmg: [{ dice: (d1 ? d1[1] : d2[2]).replace(/\s/g, ''), type: (d1 ? d1[2] : d2[3]).toLowerCase() }], of: (d1 ? /^(?:its|the target's)$/i.test(d1[3]) : /^the target's$/i.test(d2[1])) ? 'target' : 'source' };
      if (wl === 'attached' && /can attack only the target but has Advantage on its attack rolls/i.test(s)) out.attAdv = true;      // a Darkmantle's (attackMods)
      const rest = hd ? s.replace(HELD, '').replace(/ends,\s*,?\s*(?:and )?/, 'ends, ').replace(/^Until th(?:e|is) grapple ends,\s*\.\s*/, '').replace(/^[a-z]/, c => c.toUpperCase()) : s;      // the sentence without it, should the rest need a note
      if (wl) {
        // "...has the Restrained condition, Blinded, and deprived of air": the bare names after it are conditions too
        const more = ((/ conditions?((?:,(?: and)? [A-Z][a-z]+)+)/.exec(s) || [])[1] || '').split(/,(?: and)? /).map(n => n.toLowerCase()).filter(n => CONDS.includes(n));
        // not when it hangs on something more ("...unless there is nowhere for it to move, in which case it also has the Stunned condition")
        const names = /\b(?:unless|in which case|if)\b[^.]*\bhas the\b/i.test(s) ? [] : condNames(s).concat(more).filter((n, i, l) => n !== wl && l.indexOf(n) === i); names.forEach(n => { if (!out.conds.some(c => c.name === n)) out.conds.push({ name: n, link: wl }); });
        if (wl === 'attached') { if (/[a-z]{3}/i.test(s.replace(WHILE_ATT, '').replace(DRAIN1, '').replace(DRAIN2, '').replace(ATT_RULE, '').replace(/(?:,? and )?the target has the [\w ,]+? conditions?/, ''))) out.notes.push(rest); }
        else if (rest && ((!names.length && !hd) || HAND.test(rest.replace(/has the [\w ,]+ conditions?/, '')))) out.notes.push(rest);
        tail = true; return;
      }
      if (tail || TAIL.test(s)) { tail = true; if (!SKIP_NOTE.test(s) && (!hd || HAND.test(rest))) out.notes.push(rest); return; }
      let gate = null, used = !!hd;
      const ch = CHARGE.exec(s); if (ch) gate = { charge: +ch[1] };
      if (/had Advantage on the attack roll/i.test(s)) gate = { adv: true };
      const hg = /has (\d+) Hit Points or fewer, it (drops to 0 Hit Points|dies|has)/i.exec(s);
      if (hg) { hpGate = +hg[1]; if (/^has$/i.test(hg[2])) gate = { hpMax: hpGate }; else { out.hp = { max: hpGate, then: /dies/i.test(hg[2]) ? 'dies' : 'zero' }; used = true; } }
      const other = /\botherwise\b/i.test(s) && hpGate ? { hpOver: hpGate } : null;
      if (!opts.noDamage && !/at the (?:start|end) of each|every 24 hours/i.test(s)) {
        // an "If ... or fewer, it drops to 0. Otherwise, the target takes N" pair can sit in one sentence or two
        const parts = hg && /otherwise/i.test(s) ? [s.slice(s.search(/otherwise/i))] : [hg ? '' : s];
        const re = /(\d+) \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage/g; let m;
        while ((m = re.exec(parts[0]))) { out.damage.push({ dice: m[2].replace(/\s/g, ''), type: m[3].toLowerCase(), gate: other || (hg ? { hpOver: hpGate } : gate) }); used = true; }
      }
      const names = hg && !/^has$/i.test(hg[2]) ? [] : condNames(s);
      if (names.length) {
        const u = untilOf(s), link = /until th(?:e|is) grapple ends/i.test(s);
        names.forEach((n, i) => { if (out.conds.some(c => c.name === n)) return; out.conds.push(Object.assign({ name: n }, gate ? { gate } : {}, link && n !== 'grappled' ? { link: 'grappled' } : u ? { until: u } : {})); });
        used = true;
      }
      const esc_ = /escape DC (\d+)/i.exec(s); if (esc_) out.escapeDC = +esc_[1];
      if ((!used || HAND.test(rest.replace(/has the [\w ,]+ conditions?/g, '').replace(/until the (?:start|end) of [\w' -]+ next turn/gi, ''))) && !SKIP_NOTE.test(s)) out.notes.push(rest);
    });
    return out;
  }
  // "First Failure: ... Second Failure: ... Success: ..." split by its labels.
  function clauses(text) {
    const out = {}; const re = /(First Failure|Second Failure|Subsequent Failures|Failure or Success|Failure by 5 or More|Failure|Success):\s*/g;
    const marks = []; let m; while ((m = re.exec(text))) marks.push({ label: m[1], at: m.index, from: re.lastIndex });
    marks.forEach((k, i) => { const key = k.label === 'First Failure' ? 'Failure' : k.label; if (out[key] === undefined) out[key] = text.slice(k.from, i + 1 < marks.length ? marks[i + 1].at : text.length).trim(); });
    out.head = marks.length ? text.slice(0, marks[0].at).trim() : text;
    return out;
  }
  // A save's failure as a stage: its effect, whether the save is repeated, and what a second failure does.
  function stageOf(cl, key = 'Failure') {
    const t = cl[key] || '';
    const st = { eff: parseEffect(t), repeat: null, second: null }, five = cl['Failure by 5 or More'] || '';
    if (/repeats the save at the end of each of its turns|At the end of each of its turns, the target repeats the save/i.test(t)) st.repeat = 'each';
    else if (/at which point it repeats the save|when it repeats the save|repeats the save at the end of its next turn/i.test(t)) st.repeat = 'next';
    if (key === 'Failure' && cl['Second Failure'] && st.repeat) st.second = stageOf(cl, 'Second Failure');
    // "...has the Paralyzed condition for 1 minute. The Paralyzed target repeats the save at the end of each of its turns, ending it on a
    // success." as a sentence of its own: the repeated save is the app's (st.repeat, applyConds), so not a note
    if (st.repeat === 'each' && st.eff.conds.length) st.eff.notes = st.eff.notes.filter(n => !REPEAT_EACH.test(n));
    // sleep: damage ends it (Sleep Breath, Nightmare, the Homunculus's and the Pseudodragon's poison), an ally's action too when the
    // text says so; "for 1 hour" or "for 10 minutes" is counted in minutes (M.wear), also for the Poisoned it hangs on
    if (/ends for the target if it takes damage|Unconscious condition[^.]*(?:if the target|until it) takes (?:any )?damage/i.test(t)) st.eff.wake = /action to wake it/i.test(t) ? true : 'damage';
    const last = /Unconscious/.test(t + five) && /for (\d+) (hour|minute)/i.exec(t); if (last && !/^1 minute/i.test(last[0].slice(4))) st.eff.mins = +last[1] * (/hour/i.test(last[2]) ? 60 : 1);
    if (key === 'Failure' && /Unconscious/.test(five)) { const b = st.by5 = stageOf(cl, 'Failure by 5 or More'); b.eff.conds = st.eff.conds.filter(c => !b.eff.conds.some(x => x.name === c.name)).concat(b.eff.conds); b.eff.mins = b.eff.mins || st.eff.mins; }
    ['Failure by 5 or More', 'Subsequent Failures', 'Failure or Success'].forEach(k => { if (key === 'Failure' && cl[k] && !SKIP_NOTE.test(cl[k]) && !(st.by5 && cl[k] === five)) st.eff.notes.push(`${k}: ${cl[k]}`); });
    return st;
  }
  // The reach of a save ability whose size stands before the save, as the 2014 packs and the short texts write it ("It exhales fire in
  // a 90-ft Cone. Dexterity Saving Throw: DC 21, each creature in that area", "Creatures within 30 ft make a DC 15 WIS save or ...",
  // "a 20-ft-radius Sphere centered on a point within 120 ft"). Only what is said before the save counts: after it come the effects
  // ("pushed 20 ft"). A distance from something else ("within 30 ft of the center of its star") is no reach: Infinity, as before.
  const NEAR = /[Ww]ithin (\d+) (?:feet|ft)\b(?! of (?!it\b|itself\b|him|her|[A-Z]))/;      // of itself, or of its own name ("of Tiamat")
  function leadRange(head, tgt = '') {
    const dc = head.search(/\bDC \d+/), st = head.search(/\w+ Saving Throw:/);
    const lead = st >= 0 ? head.slice(0, st) : dc < 0 ? head : head.slice(0, dc) + head.slice(dc).split(/:| or |\. /)[0];
    // measured from somewhere else ("within 60 ft of the crystal", "a Sphere centered on each hammer") or along its own move
    if (/within \d+ (?:feet|ft) of (?!it\b|itself\b|him|her|each other|[A-Z])/.test(lead) || /\b[Mm]oves?\b[^.]*\b[Ss]peed\b/.test(lead)) return Infinity;
    const one = (re, t = lead) => +((re.exec(t) || [])[1] || 0);
    // a point it picks: "within 120 ft", "throws a grenade up to 60 ft", "an area up to 120 ft away from it"; then what goes on from
    // there: "each creature within 10 ft of that point", a rope that moves "up to 20 ft", a wave "up to 250 ft long"
    const near = one(NEAR) || one(/(?:throws|hurls|lobs)[^.]*? up to (\d+) (?:feet|ft)\b/i) || one(/up to (\d+) (?:feet|ft) away from (?:it|him|her)\b/i);
    const on = near ? one(/within (\d+) (?:feet|ft) of that point/i, tgt) + one(/\bto move up to (\d+) (?:feet|ft)\b/i) + one(/\bup to (\d+) (?:feet|ft) long\b/i) : 0;
    const sph = one(/(\d+)-(?:foot|ft)[- ]radius/i);
    if (sph) return near ? sph + near + on : /centered on (?!it\b|itself\b|him|her|a point|that point|[A-Z])/.test(lead) ? Infinity : sph + (/\bpoint\b/i.test(lead) ? 60 : 0);      // around itself unless it is put on a point
    let far = 0, m; const re = /(\d+)-(?:foot|ft)(?!-wide)(?:-long)?[^.]*?(Cone|Line|Emanation|Cube|square)|\bline[^.]*? (\d+) (?:feet|ft) long/gi;
    while ((m = re.exec(lead))) far = Math.max(far, +(m[1] || m[3]) + (/cube|square/i.test(m[2] || '') ? near : 0));
    return far || (near ? near + on : Infinity);
  }
  // A list of options ("It shoots three of the following eye rays ... within 120 ft: • 1: ...", "one of the following breath weapons:
  // • ..."): the reach said before the list, else the longest of the options; Infinity when an option states none.
  function optRange(text) {
    const parts = text.split('•'), intro = leadRange(parts[0]);
    return intro !== Infinity ? intro : Math.max(...parts.slice(1).map(x => leadRange(x.split(/Failure:|Success:/)[0])));
  }
  const plans = new Map();      // stat block action -> its plan (read once)
  function planOf(a, slot) {
    if (plans.has(a)) return plans.get(a);
    let name = a.name, text = a.text || '';
    // a save printed inside another entry ("Spellcasting ... Weakening Breath. Strength Saving Throw: ...")
    if (/^spellcasting$/i.test(name)) { const br = /((?:[A-Z][a-z]+ )?Breath)\. \w+ Saving Throw:/.exec(text); if (br) { name = br[1]; text = text.slice(br.index + br[1].length + 2); } }
    const cl = clauses(text);
    const tgt = (/Saving Throw: DC \d+,?\s*(.*)$/s.exec(cl.head) || [])[1] || '';
    const p = { name, slot, text, abil: a.save.abil, dc: a.save.dc, half: !!a.save.half || /^Half damage/i.test(cl.Success || ''), tag: a.tag || '',
      recharge: a.recharge || 0, perDay: a.perDay || (/Recharge after a/i.test(a.tag || '') ? 1 : 0), area: /\b(?:each|any) (?:creature|enemy|Humanoid|Beast)/i.test(tgt), who: tgt.replace(/\s+/g, ' ').replace(/\.$/, '') };
    let m;
    if ((m = /(\d+)-(?:foot|ft)-radius[^.]*?(?:Sphere|Cylinder)/i.exec(tgt))) { const w = /within (\d+) (?:feet|ft)\b/i.exec(tgt) || /(\d+) (?:feet|ft)\b/i.exec(cl.head.replace(tgt, '')); p.range = +m[1] + (w ? +w[1] : /centered on (?!a point)/i.test(tgt) ? 0 : 60); }
    else if ((m = /(\d+)-(?:foot|ft)(?:-long)?[^.]*?(?:Cone|Line|Emanation|Cube)/i.exec(tgt))) p.range = +m[1];
    else if ((m = NEAR.exec(tgt))) p.range = +m[1];
    else if (/'s space|whose space|destination space/i.test(tgt)) p.range = 5;
    else if ((m = /(\d+)-?foot Emanation/i.exec(cl.head))) p.range = +m[1];
    else p.range = /•/.test(text) ? optRange(text) : leadRange(cl.head, tgt);
    p.needs = /Charmed or Grappled by/i.test(tgt) ? { by: ['charmed', 'grappled'] } : /Grappled by/i.test(tgt) ? { by: ['grappled'] } : /Charmed by/i.test(tgt) ? { by: ['charmed'] }
      : /has the Prone condition/i.test(tgt) ? { any: ['prone'] } : /Frightened creature/i.test(tgt) ? { any: ['frightened'] } : /has the Grappled, Incapacitated, or Restrained/i.test(tgt) ? { any: ['grappled', 'incapacitated', 'restrained', 'paralyzed', 'stunned', 'unconscious'] }
      : /that has 0 Hit Points/i.test(tgt) ? { hp0: true } : null;
    p.fail = cl.Failure !== undefined ? stageOf(cl) : { eff: { damage: (a.damage || []).map(d => ({ dice: d.dice, type: d.type })), conds: [], notes: [text], escapeDC: 0, hp: null }, repeat: null, second: null };
    if (!p.fail.eff.damage.length && (a.damage || []).length && /\d+ \(\d+d\d+[^)]*\) damage/.test(cl.Failure || '')) p.fail.eff.damage = a.damage.map(d => ({ dice: d.dice, type: d.type || 'untyped' }));   // "damage of the type chosen..."
    // damage dealt before the save, whatever its result ("Every creature in that area takes 45 radiant damage. Wisdom Saving Throw: ...": a Marut's Blazing Edict)
    const flat = p.fail.eff.damage.length ? null : /\btakes (\d+) ([A-Za-z]+) damage\. \w+ Saving Throw:/.exec(cl.head);
    if (flat) { p.fail.eff.damage = [{ dice: flat[1], type: flat[2].toLowerCase() }]; p.rider = true; }
    p.one = /only one (?:creature|target) (?:Grappled by this action )?at a time/i.test(text) && p.fail.eff.conds.some(c => c.name === 'grappled');      // a Trapper's Smother
    p.attLock = /can't use [\w' ]+? again until it detaches/i.test(text) && p.fail.eff.conds.some(c => c.name === 'attached');      // a leech's Leech (stateOf)
    p.avg = p.fail.eff.damage.reduce((s, d) => s + (window.SRDEngine && SRDEngine.dice ? SRDEngine.dice.average(d.dice) : 0), 0);
    p.auto = p.fail.eff.damage.length > 0 || p.fail.eff.conds.length > 0 || !!p.fail.eff.hp;
    plans.set(a, p); return p;
  }
  // The save abilities of a foe: its actions and Bonus Actions that call for a saving throw.
  function abilities(e) {
    const m = def(e); if (!m) return [];
    const out = [];
    [['actions', 'action'], ['bonusActions', 'bonus']].forEach(([g, slot]) => (m[g] || []).forEach(a => { if (a.toHit === undefined && a.save && a.save.dc && !/^multiattack$/i.test(a.name)) out.push(planOf(a, slot)); }));
    const c = castingOf(e); if (c) c.spells.forEach(s => { if (s.plan && !out.some(a => a.name === s.plan.name)) out.push(s.plan); });
    return out;
  }

  // ------------------------------------------------------------------
  // SPELLCASTING: "casts one of the following spells ... At Will: ... 1/Day Each: ..."
  // A spell with a spell attack or a save becomes an ability like the others (plan.spellKind: 'attack' | 'save').
  // ------------------------------------------------------------------
  // Spells that are not for a fight, or that work in a way a single save does not cover: listed "by hand".
  const BY_HAND = /^(Scrying|Detect Thoughts|Zone of Truth|Geas|Dream|Modify Memory|Animal Messenger|Animal Friendship|Gaseous Form|Control Water|Dispel Evil and Good|Calm Emotions|Power Word Stun|Prismatic Spray)$/i;     // Prismatic Spray: a d8 ray per target
  const spellData = name => { try { const E = window.SRDEngine; const slug = E.spellSlug ? E.spellSlug(name) : String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-'); return (E.SPELLS || {})[slug] || (E.lookupSpell ? E.lookupSpell(name) : null) || null; } catch (x) { return null; } };
  function spellFt(sp) {
    const r = String(sp.range || ''); let m = /(\d+)\s*(?:feet|foot|ft)/i.exec(r); if (m) return +m[1];
    if (/touch/i.test(r)) return 5;
    m = /(\d+)-foot/i.exec(sp.text || ''); return m ? +m[1] : 60;
  }
  // How many creatures a save spell that is not an area targets (SRD 5.2.1 text): "Each creature of your choice" (Compulsion, Enthrall,
  // Divine Word), "Up to three creatures" (Bane), "twelve or fewer creatures" (Mass Suggestion), Chain Lightning's first target "and as
  // many as three other targets", plus "one additional creature [Humanoid] for each spell slot level above N" (Hold Person, Command).
  // shortcut: Chain Lightning's others must be within 30 ft of the first; taken as anyone in range, upgrade if heroes' gaps are tracked off the map
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  function targetCount(text, up) {
    const n = w => NUM[String(w).toLowerCase()] || +w || 1; let m;
    const base = (m = /\bup to (\w+) creatures\b|\b(\w+) or fewer creatures\b/i.exec(text)) ? n(m[1] || m[2])      // before "of your choice": Bane says both
      : (m = /\bas many as (\w+) other targets\b/i.exec(text)) ? 1 + n(m[1])
      : /\b(?:each|any) creature of your choice|\bcreatures of your choice that you can see/i.test(text) ? Infinity : 1;
    return base + (up > 0 && /\b(?:target|affect) one additional (?:creature|Humanoid) for each spell slot level above/i.test(text) ? up : 0);
  }
  M.targetCount = targetCount;
  // The plan of one spell cast by a monster: level (a "level 3 version"), save DC and spell attack bonus of the caster.
  function spellPlan(name, level, dc, toHit, uses, evil) {      // evil: Spirit Guardians deals Necrotic
    const sp = spellData(name); if (!sp || BY_HAND.test(sp.name)) return null;
    const base = parseInt(sp.level) || 0, lv = Math.max(base, parseInt(level) || base), up = lv - base;
    const dmg = (sp.damage || []).map((d, i) => { let dice = String(d.dice).replace(/\s/g, ''); if (!i && up > 0 && sp.upcast && sp.upcast.dice) { const k = Math.floor(up / (sp.upcast.per || 1)); for (let j = 0; j < k; j++) dice += '+' + sp.upcast.dice; } return { dice, type: String((evil && d.evilType) || d.type || '').toLowerCase() }; });
    const isAtk = !!sp.attack && dmg.length > 0, isSave = !!sp.save && !isAtk;
    const isDarts = !isAtk && !isSave && !!sp.autoHit && !!sp.darts && dmg.length > 0;      // Magic Missile: darts that always hit
    if (!isAtk && !isSave && !isDarts) return null;
    const text = String(sp.text || sp.desc || '');
    // damage that comes later (Acid Arrow, Vitriolic Sphere) or from a second roll (Ice Knife's burst) is left to the note
    // "3d8 Radiant damage (if you are good) or 3d8 Necrotic damage (if you are evil)": one or the other, not both
    if (dmg.length > 1 && new RegExp(`${reEsc(dmg[0].dice)} ${dmg[0].type} damage[^.]*?\\bor ${reEsc(dmg[1].dice)} ${dmg[1].type} damage`, 'i').test(String(sp.text || ''))) dmg.length = 1;
    const later = !!sp.later || !!sp.burst;       // the spell data's later damage (Acid Arrow, Vitriolic Sphere) or burst (Ice Knife)
    // "... and 2d4 Acid damage at the end of its next turn" (Acid Arrow, Vitriolic Sphere): rolled at the end of the hero's next turn
    const upLater = up > 0 && sp.upcast && sp.upcast.dice && /both initial and later/i.test(text) ? Array(Math.floor(up / (sp.upcast.per || 1))).fill('+' + sp.upcast.dice).join('') : '';
    const laterDmg = sp.later ? { dice: sp.later.dice + (sp.later.upcast ? upLater : ''), type: String(sp.later.type).toLowerCase() } : null;
    const lasting = !isAtk && dmg.length > 0 && !!sp.concentration;
    // a lasting area: an Emanation around the caster (Spirit Guardians) or a place the heroes it caught stay in (Moonbeam, Wall of Fire)
    const zone = lasting ? { radius: /^self/i.test(sp.range || '') ? +((/(\d+)-foot Emanation/i.exec(text) || [])[1] || 0) : 0, save: !/deals [^.]*damage to each creature that ends its turn/i.test(text) } : null;
    // Spirit Guardians, Conjure Woodland Beings (SRD 5.2.1): the save comes when the Emanation enters a creature's space or it enters the
    // Emanation (none when cast), and at the end of its turn there, once a turn; Spirit Guardians halves Speed in it
    if (zone && zone.radius) Object.assign(zone, { enter: /whenever the Emanation enters/i.test(text), slow: /Speed is halved in the Emanation/i.test(text), once: /only once per turn/i.test(text) });
    // Compulsion: "After moving in this way, a target repeats the save" (Spells.repeatMode 'moved'). shortcut: a foe is taken to
    // name a direction with its Bonus Action every turn, so the hero repeats the save at the end of each turn; upgrade if foes get a direction button
    const moved = /after moving in this way, (a|the) target repeats the sav/i.test(text);
    const repeat = moved || /At the end of each of its turns, the target repeats the save|repeats the save at the end of each of its turns/i.test(text) ? 'each' : /at which point it must repeat the save/i.test(text) ? 'next' : null;
    const conds = sp.condition && CONDS.includes(sp.condition) ? [Object.assign({ name: sp.condition }, repeat ? {} : sp.concentration || /minute/i.test(sp.duration || '') ? { until: { when: 'end', of: 'target', turns: /^sleep$/i.test(sp.name) ? 1 : 10 } } : {})] : [];
    const areaText = ((/Each creature in (?:an? |the )?([^.]*?)(?: must| makes| that)/i.exec(text) || [])[1] || '').replace(/,? ?(?:centered (?:on|there).*|originating from you|within range)$/i, '').trim();
    const short = text.length > 260 ? text.slice(0, 257) + '…' : text;
    // Sleep: "If the target fails the second save, the target has the Unconscious condition for the duration"; damage wakes it,
    // and the spell (Concentration) ends on it when the caster is out of the fight; an ally's action wakes it too (M.pcActions)
    const sec = repeat === 'next' ? ((/fails the second save, the target has the (\w+) condition/i.exec(text) || [])[1] || '').toLowerCase() : '';
    const wake = /ends on a target if it takes damage/i.test(text), conc = !!sp.concentration;
    const second = CONDS.includes(sec) ? { eff: { damage: [], conds: [{ name: sec, until: { when: 'end', of: 'target', turns: 10 } }], notes: [], escapeDC: 0, hp: null, wake, conc }, repeat: null, second: null } : null;
    const p = { name: sp.name, slot: 'action', text, spell: true, spellKind: isAtk ? 'attack' : isDarts ? 'darts' : 'save', level: lv, abil: sp.save || '', dc, toHit, half: !!sp.saveHalf || (later && /half/i.test(text)), tag: `spell${lv ? `, level ${lv}` : ''}${uses ? `, ${uses}/Day` : ', At Will'}`,
      recharge: 0, perDay: uses || 0, area: !!sp.area && !isAtk, who: isAtk ? `one creature within ${spellFt(sp)} feet` : sp.area ? `each creature in ${areaText || 'the area'}` : `one creature within ${spellFt(sp)} feet`,
      range: spellFt(sp) + (sp.area && /radius/i.test(text) && !/^self/i.test(sp.range || '') ? (parseInt((/(\d+)-foot-radius/i.exec(text) || [])[1]) || 0) : 0), needs: null,
      rays: isAtk ? (parseInt(sp.rays) || 1) + (sp.rays && up > 0 ? up : 0) : isDarts ? (parseInt(sp.darts) || 3) + up * ((sp.upcast && parseInt(sp.upcast.darts)) || 0) : 0,
      fail: { eff: { damage: dmg, conds, notes: (isAtk ? ((later && !laterDmg) || /Hit or miss|next attack roll/i.test(text) ? [short] : laterDmg && /On a miss/i.test(text) ? ['On a miss, the target takes half the initial damage only: apply it by hand.'] : []) : ((later && !laterDmg) || (!dmg.length && !conds.length) || (conds.length && !repeat) || (dmg.length && !sp.saveHalf && !laterDmg) ? [short] : [])).concat(lasting ? [zone.radius ? (zone.enter ? `No save when it is cast. While the caster concentrates, a hero makes the save when they enter the ${zone.radius}-foot Emanation, when it moves onto them, or at the end of their turn there, once a turn${zone.slow ? '; their Speed is halved in it' : ''} (the app rolls it).` : `It lasts while the caster concentrates: a hero within ${zone.radius} feet of it at the end of their turn takes it again (the app rolls it).`) : 'It lasts while the caster concentrates: a hero it caught takes it again at the end of each of their turns until they leave it (the ✕ on the caster\'s card) or the spell ends (the app rolls it).'] : []), escapeDC: 0, hp: null, wake: !!second && wake, conc }, repeat: conds.length ? repeat : null, second: conds.length ? second : null } };
    if (isDarts) { p.fail.eff.notes = []; p.who = `one creature or several within ${spellFt(sp)} feet`; }
    p.count = isSave && !sp.area ? targetCount(text, up) : 1;
    if (p.count > 1) p.who = `${p.count === Infinity ? 'any creatures of its choice' : `up to ${p.count} creatures`} within ${spellFt(sp)} feet`;
    p.conc = conc; p.later = laterDmg; p.zone = zone; p.rider = !!sp.saveRider;
    if (moved && conds.length) p.fail.eff.notes.push(`Each turn the caster names a direction: on their next turn a ${cap(sp.condition)} hero must use as much of their movement as possible to move that way, by the safest route (move them on the map), then repeats the save at the end of that turn.`);
    p.avg = dmg.reduce((s, d) => s + (window.SRDEngine && SRDEngine.dice ? SRDEngine.dice.average(d.dice) : 0), 0) * (p.rays || 1);
    p.auto = dmg.length > 0 || conds.length > 0;
    p.verbal = /(^|[\s,])V([\s,]|$)/.test(String(sp.components || 'V'));      // the Silence spell stops these
    p.somatic = /(^|[\s,])S([\s,]|$)/.test(String(sp.components || 'S'));     // Slow: 25 percent of these fail (slowFails)
    return p;
  }
  const castings = new Map();
  function castingOf(e) {
    const m = def(e); if (!m) return null;
    if (castings.has(m)) return castings.get(m);
    const a = (m.actions || []).find(x => /^Spellcasting/i.test(x.name)); let c = null;
    if (a && /casts one of the following spells/i.test(a.text || '')) {
      const t = a.text, at = t.search(/At Will:|\d\/Day/);
      const abil = ABIL[((/using (\w+) as (?:the )?spellcasting ability/i.exec(t) || [])[1] || '').toLowerCase()] || 'cha';
      const R = window.SRDEngine && SRDEngine.rules, pb = m.pb || (R && R.pbForCR ? R.pbForCR(m.cr || 0) : 2), mod = R && R.mod ? R.mod((m.abilities || {})[abil] || 10) : 0;
      const dc = +((/spell save DC (\d+)/i.exec(t) || [])[1] || 0) || 8 + pb + mod, toHit = +((/\+(\d+) to hit with spell attacks/i.exec(t) || [])[1] || 0) || dc - 8;
      c = { dc, toHit, abil, spells: [], other: [] };
      let body = at >= 0 ? t.slice(at) : ''; const cut = body.search(/\s(?:[A-Z][a-z]+ )?Breath\. /); if (cut >= 0) body = body.slice(0, cut);
      body.split(/(?=At Will:|\d\/Day(?: Each)?:)/).forEach(seg => {
        const mm = /^(At Will|(\d)\/Day(?: Each)?):\s*([\s\S]*)$/.exec(seg.trim()); if (!mm) return;
        mm[3].split(/,\s*(?![^()]*\))/).forEach(raw => {
          const n = raw.trim().replace(/\.$/, ''); if (!n || n.length > 60 || /:/.test(n)) return;
          const name = n.replace(/\s*\(.*\)$/, ''), lv = +((/level (\d) version/i.exec(n) || [])[1] || 0), uses = mm[2] ? +mm[2] : 0;
          const plan = spellPlan(name, lv, dc, toHit, uses, /\bevil\b/i.test(m.alignment || ''));
          if (plan) c.spells.push({ name, plan }); else c.other.push(`${n}${uses ? ` (${uses}/Day)` : ''}`);
        });
      });
    }
    castings.set(m, c); return c;
  }
  M.casting = castingOf;
  // A spell attack (Scorching Ray, Guiding Bolt): rolled like its other attacks, once per ray.
  function castAttack(e, ab, mids) {
    const m = memberById(mids[0]); if (!m || !live(e)) return false;
    const r = enemyRestrictions(e); if (r.blocked.action) { logMsg(`🚫 ${e.name} can't cast ${ab.name}: ${r.blocked.action}.`); return false; }
    const st = stateOf(e, ab); if (!st.ready) { logMsg(`🚫 ${e.name} can't cast ${ab.name}: ${st.why}.`); return false; }
    if (!canAttackTarget(r, m.id)) { logMsg(`🚫 ${e.name} can't cast ${ab.name} at ${memberName(m)}: ${cantAttackWhy(r, m.id)}.`); return false; }
    const tmp = { name: ab.name, toHit: ab.toHit, kind: 'ranged', range: [ab.range, ab.range], damage: ab.fail.eff.damage.map(d => ({ dice: d.dice, type: d.type })), spell: true, later: ab.later || null };
    if (window.Range && Range.foeInRange && !Range.foeInRange(e, tmp, m.id)) { logMsg(`🚫 ${e.name} can't cast ${ab.name} at ${memberName(m)}: ${distTo(e, m.id)} ft away, the spell reaches ${ab.range} ft (or the way is blocked).`); return false; }
    const aw = actionWhy(e, ab); if (aw) { logMsg(`🚫 ${e.name} can't cast ${ab.name}: ${aw}.`); return false; }
    spendAction(e, ab);
    if (window.Counter && Counter.attempt(e, ab)) { saveData(); render(); return true; }      // Counterspell: the action is wasted, the use is not (js/counterspell.js)
    if (slowFails(e, ab)) { spendUse(e, ab); saveData(); render(); return true; }
    spendUse(e, ab);
    logMsg(`🔮 **${e.name}** casts **${ab.name}** (${ab.tag}): ${ab.rays > 1 ? `${ab.rays} rays, ` : ''}spell attack +${ab.toHit}.`);
    e.attacks = (e.attacks || []).concat([tmp]);
    try { for (let i = 0; i < (ab.rays || 1); i++) { if (!live(e) || !memberUp(m)) break; enemyAttack(e.id, e.attacks.indexOf(tmp), m.id); } }
    finally { e.attacks = e.attacks.filter(x => x !== tmp); }
    noteLine(e, ab.name, ab.fail.eff.notes);
    saveData(); render();
    return true;
  }
  const shieldUp = m => ((m.id === P.activeId ? S.effects : (m.data || {}).effects) || []).some(x => /^shield$/i.test(String(x.name || '')));
  // Magic Missile: every dart hits the hero it was sent at. mids: one id per dart; fewer ids than darts take turns (one id: all
  // at that hero). Shield cast as a Reaction when targeted, or one already up, means no damage from it to that hero (the spell's text).
  function castDarts(e, ab, mids) {
    const shots = mids.length ? Array.from({ length: ab.rays }, (_, i) => String(mids[i % mids.length])) : [];
    const list = [...new Set(shots)].map(id => ({ m: memberById(id), n: shots.filter(x => x === id).length }));
    if (!list.length || list.some(x => !x.m) || !live(e)) return false;
    const r = enemyRestrictions(e); if (r.blocked.action) { logMsg(`🚫 ${e.name} can't cast ${ab.name}: ${r.blocked.action}.`); return false; }
    const st = stateOf(e, ab); if (!st.ready) { logMsg(`🚫 ${e.name} can't cast ${ab.name}: ${st.why}.`); return false; }
    for (const { m } of list) {
      if (!canAttackTarget(r, m.id)) { logMsg(`🚫 ${e.name} can't cast ${ab.name} at ${memberName(m)}: ${cantAttackWhy(r, m.id)}.`); return false; }
      if (!inRange(e, ab, m.id)) { logMsg(`🚫 ${e.name} can't cast ${ab.name} at ${memberName(m)}: ${distTo(e, m.id)} ft away, the spell reaches ${ab.range} ft.`); return false; }
    }
    const aw = actionWhy(e, ab); if (aw) { logMsg(`🚫 ${e.name} can't cast ${ab.name}: ${aw}.`); return false; }
    spendAction(e, ab);
    if (window.Counter && Counter.attempt(e, ab)) { saveData(); render(); return true; }
    if (slowFails(e, ab)) { spendUse(e, ab); saveData(); render(); return true; }
    spendUse(e, ab);
    logMsg(`🔮 **${e.name}** casts **${ab.name}** (${ab.tag}): ${ab.rays} darts of force at ${list.map(x => `${memberName(x.m)}${list.length > 1 ? ` (${x.n})` : ''}`).join(', ')}, each hits automatically.`);
    let dart = 0;
    list.forEach(({ m, n }) => {
      const first = dart; dart += n;
      if (m.id !== P.activeId) switchMember(m.id);
      const who = $('charName').value || 'You';
      try { if (window.Terrain && Terrain.total && Terrain.total(e, m.id)) { logMsg(`🧱 ${who} ${verbFor(who, 'has')} **Total Cover** from ${e.name}: ${ab.name} can't reach.`); return; } } catch (x) {}
      const up = shieldUp(m);
      const sh = up ? null : window.Reactions && Reactions.onMissile ? Reactions.onMissile({ foe: e, spell: ab.name, darts: n }) : null;
      if (up || sh) { logMsg(`${sh ? sh.line + '\n' : ''}🛡️ **Shield**: ${who} ${verbFor(who, 'takes')} no damage from ${ab.name}.`); return; }
      // Each dart is its own damage (Concentration, Resistance), but the log gets one line for the darts and one for the HP lost.
      const rolls = [], real = window.logMsg, held = [];
      window.logMsg = (...a) => { held.push(a); };
      try {
        for (let i = 0; i < n; i++) {
          if (!memberUp(m)) break;
          ab.fail.eff.damage.forEach(d => { const x = foeDice(d.dice); rolls.push({ x, type: d.type }); hurtMember(m, e, x.total, d.type, `${e.name}'s ${ab.name}`); });
        }
      } finally { window.logMsg = real; }
      if (rolls.length) logMsg(`${rolls.length > 1 ? `Darts ${first + 1}–${first + rolls.length}` : `Dart ${first + 1}`} → ${who}: ${rolls.map(r => r.x.total).join(' + ')}${rolls.length > 1 ? ` = **${rolls.reduce((s, r) => s + r.x.total, 0)}**` : ''} ${[...new Set(rolls.map(r => r.type))].join(' and ')} (${rolls.map(r => r.x.text).join(', ')})`);
      const hit = /^🩸 (.+?) (takes?) \*\*(\d+)\*\* damage from (.+?)\. HP (\d+)\/(\d+)\.$/, hits = held.filter(a => hit.test(String(a[0])));
      if (hits.length > 1) {
        const last = String(hits[hits.length - 1][0]).match(hit), sum = hits.reduce((s, a) => s + +String(a[0]).match(hit)[3], 0);
        hits[hits.length - 1][0] = `🩸 ${last[1]} ${last[2]} **${sum}** damage from ${last[4]} (${hits.length} darts). HP ${last[5]}/${last[6]}.`;
        hits.slice(0, -1).forEach(a => { a.skip = true; });
      }
      held.forEach(a => { if (!a.skip) logMsg(...a); });
    });
    if (window.FX) FX.flushAfter();
    saveData(); render();
    return true;
  }
  M.abilities = abilities; M.parseEffect = parseEffect; M.def = def;
  // The stat block as text, folded, for a foe card's ⋯ panel (js/battle.js). It used to be only on the Adventure page's
  // fight table (removed December 2026): size, type, senses, languages, then traits, actions, Bonus Actions, Reactions
  // and Legendary Actions, each with its own text. '' when the foe has no known stat block (a foe typed in by hand).
  M.statBlockHTML = e => {
    const m = def(e); if (!m) return '';
    const sec = (title, list) => (list || []).length ? `<div class="section-label">${title}</div>` + list.map(t => `<p style="margin:2px 0"><strong>${esc(t.name)}.</strong> ${esc(t.text || '')}</p>`).join('') : '';
    const info = [m.size, m.type, m.alignment, m.senses, m.languages && 'Languages: ' + m.languages].filter(Boolean).map(esc).join(' · ');
    return `<details class="bt-statblock" style="font-size:.76rem;line-height:1.35;margin:4px 0"><summary>📜 Stat block: ${esc(m.name)}</summary><p class="muted">${info}</p>${sec('TRAITS', m.traits)}${sec('ACTIONS', m.actions)}${sec('BONUS ACTIONS', m.bonusActions)}${sec('REACTIONS', m.reactions)}${sec('LEGENDARY ACTIONS', m.legendaryActions)}</details>`;
  };

  // ------------------------------------------------------------------
  // USES: Recharge X-6 and N/Day
  // ------------------------------------------------------------------
  function stateOf(e, ab) {
    const u = (e.uses || {})[ab.name];
    // the Silence spell (js/spellfx.js): no spell with a Verbal component
    if (ab.spell && ab.verbal !== false && (e.effects || []).some(x => x && x.mods && x.mods.silenced)) return { ready: false, why: 'it is in magical silence (the spell has a Verbal component)', label: '🔇' };
    if (ab.recharge && u === 'spent') return { ready: false, why: `it hasn't recharged (needs ${ab.recharge}${ab.recharge < 6 ? '-6' : ''} on a d6 at the start of its turn)`, label: `↻ ${ab.recharge}${ab.recharge < 6 ? '-6' : ''}` };
    if (ab.perDay && (parseInt(u) || 0) >= ab.perDay) return { ready: false, why: 'no uses left today', label: `0/${ab.perDay}` };
    const has = ab.one && P.members.find(m => !memberDead(m) && needsMet(e, { needs: { by: ['grappled'] } }, m));      // "it can smother only one creature at a time"
    if (has) return { ready: false, why: `it already holds ${memberName(has)} (one creature at a time)`, label: '🤼', held: true };
    const on = ab.attLock && P.members.find(m => { const c = attOf(condsOf(m), e.id); return !memberDead(m) && c && c.mon && c.mon.by === ab.name; });
    if (on) return { ready: false, why: `it is attached to ${memberName(on)} (not again until it detaches)`, label: '🦇', held: true };
    return { ready: true, label: ab.recharge ? `↻ ${ab.recharge}${ab.recharge < 6 ? '-6' : ''}` : ab.perDay ? `${ab.perDay - (parseInt(u) || 0)}/${ab.perDay}` : '' };
  }
  function spendUse(e, ab) {
    if (!ab.recharge && !ab.perDay) return;
    e.uses = e.uses || {};
    e.uses[ab.name] = ab.recharge ? 'spent' : (parseInt(e.uses[ab.name]) || 0) + 1;
  }
  // The DM readies a spent ability by hand (the ↻ on its button).
  M.reset = (id, idx) => { const e = foe(id), ab = e && abilities(e)[idx]; if (!ab || !e.uses) return; delete e.uses[ab.name]; logMsg(`↻ ${e.name}'s **${ab.name}** is ready again (set by hand).`); saveData(); render(); };
  // Start of a monster's turn: every spent Recharge ability rolls its d6.
  function rollRecharge(e) {
    if (!live(e) || !e.uses) return;
    abilities(e).concat((e.attacks || []).map(a => limitOf(e, a)).filter(Boolean)).forEach(ab => {
      if (!ab.recharge || e.uses[ab.name] !== 'spent') return;
      const d = die(6);
      if (d >= ab.recharge) { delete e.uses[ab.name]; logMsg(`🎲 ${e.name}'s **${ab.name}** recharges (rolled ${d}, needed ${ab.recharge}+).`); }
      else logMsg(`🎲 ${e.name}'s ${ab.name} doesn't recharge (rolled ${d}, needs ${ab.recharge}+).`);
    });
  }

  // ------------------------------------------------------------------
  // A HERO'S SAVING THROW against a monster (the hero is on screen)
  // ------------------------------------------------------------------
  function pcSave(abil, dc, label, e, spell, against) {   // against: the conditions it avoids or ends (Advantage from Fey Ancestry...)
    const dis = window.CursedItems && CursedItems.saveDis ? CursedItems.saveDis(e) : '';     // Demon Armor's curse against a demon (js/curseditems.js)
    let cover = 0; try { cover = abil === 'dex' && e && window.Terrain && Terrain.saveBonus ? (Terrain.saveBonus(e, P.activeId) || 0) : 0; } catch (x) { cover = 0; }
    return pcSaveLog(abil, dc, label, { spell, dis, cover, against: against || [] });     // spell: Blessing of Magic Resistance (js/gifts.js); then Bless, Bane, Indomitable, Luck...
  }
  // The Sleep spell and Sleep Breath: an elf can't be put to sleep by magic (Trance), and the spell's text also lets a
  // creature with Immunity to Exhaustion succeed automatically. Returns why the hero on screen is safe, or null.
  function sleepProof(ab) {
    if (!/^Sleep( Breath)?$/i.test(ab.name)) return null;
    if (/\belf\b/i.test($('charRace').value || '')) return 'is an elf (Trance): magic can\'t put them to sleep';
    if (/^Sleep$/i.test(ab.name) && window.FX && FX.immuneTo('exhaustion')) return 'has Immunity to Exhaustion';
    return null;
  }

  // ------------------------------------------------------------------
  // CONDITIONS A MONSTER PUTS ON A HERO, and when they end
  // S.conditions[name].mon = { src, srcName, by, grp, when, of, turns, skip, rep: {abil, dc, mode, left, second}, link, escapeDC, wake, conc }
  // wake: damage ends it, and an ally's action (1) or not ('damage'); S.conditions[name].mins: minutes left, outside the turns (M.wear)
  // ------------------------------------------------------------------
  const gateOk = (g, ctx) => !g || ((g.charge === undefined || (ctx.moved || 0) >= g.charge) && (!g.adv || ctx.adv) && (g.hpMax === undefined || ctx.hp <= g.hpMax) && (g.hpOver === undefined || ctx.hp > g.hpOver));
  // The hero on screen gets the conditions of a stage. save {abil, dc} is what a repeated save rolls against.
  function applyConds(e, by, save, st, ctx = {}) {
    const mid = P.activeId, cur = curId(); const got = [], linked = {};
    // Several creatures can be attached to one hero (a swarm of stirges): the first in the Attached state, the others in its .more.
    // A Cloaker wraps the whole body: only one of those (one that splits damage) per hero.
    const list = attList(S.conditions), mine = attOf(S.conditions, e.id);
    const other = !mine && st.eff.share && st.eff.conds.some(c => c.name === 'attached') ? list.find(x => x.mon && x.mon.share) : null;
    if (other) logMsg(`🦇 ${e.name} can't attach to ${$('charName').value || 'you'}: ${other.mon.srcName || 'another cloaker'} already wraps ${$('charName').value ? 'them' : 'you'} (one per hero).`);
    st.eff.conds.forEach(c => {
      if (!gateOk(c.gate, ctx) || (c.link === 'poisoned' && !isOn(S.conditions.poisoned))) return;      // "While Poisoned": not for a hero immune to it
      if (other && (c.name === 'attached' || c.link === 'attached')) return;
      if (c.name === 'attached' && mine) return;      // already on: it stays as it is (a Darkmantle's next Crush)
      // another creature is attached already: this one joins it (its own chip, drain, detach); a Blinded that came with another
      // attacher stays that one's, and passes to this one if that one lets go first (sweep)
      const was = S.conditions[c.name], join = c.name === 'attached' && list.length > 0;
      const keep = c.link === 'attached' && isOn(was) && typeof was === 'object' && was.mon && was.mon.link === 'attached' && String(was.source) !== String(e.id);
      if (!join && !keep) setCondition(c.name, true, e.id);
      const on = S.conditions[c.name]; if (!join && !keep && (!on || typeof on !== 'object' || String(on.source) !== String(e.id))) return;   // immune
      const mon = { src: e.id, srcName: e.name, by, grp: `${e.id}|${by}` };
      if (c.link) mon.link = c.link;
      else if (st.repeat && save) { mon.when = 'end'; mon.of = mid; mon.rep = { abil: save.abil, dc: save.dc, mode: st.repeat, left: 10, second: st.second || null, spell: !!save.spell }; }
      else if (c.until) { mon.when = c.until.when; mon.of = c.until.of === 'source' ? e.id : mid; mon.turns = c.until.turns; }
      // "its next turn" said during that creature's own turn means the one after this
      if (mon.when === 'end' && String(mon.of) === String(cur) && !(c.until && c.until.now)) mon.skip = 1;
      if (c.name === 'grappled' && st.eff.escapeDC) mon.escapeDC = st.eff.escapeDC;
      if (c.name === 'grappled' && st.eff.held) mon.dmg = st.eff.held;          // dealt at the start of each of their turns (heldTick)
      // the Detach button (DC, plain Strength, the target only, or no check); M.attachShare; drainTick; attackMods
      if (c.name === 'attached') { const f = st.eff; if (f.detachDC) mon.detachDC = f.detachDC; ['detachStr', 'detachSelf', 'detachFree', 'share'].forEach(k => { if (f[k]) mon[k] = 1; }); if (f.drain) mon.drain = f.drain; if (f.attAdv) mon.adv = 1; }
      if (st.eff.wake && c.name !== 'poisoned') mon.wake = st.eff.wake === 'damage' ? 'damage' : 1;          // ends if the hero takes damage (M.hurt)
      if (st.eff.mins && !mon.when && !mon.link && !join && !keep) on.mins = st.eff.mins;
      if (st.eff.conc) mon.conc = 1;          // ends with its caster (sweep)
      if (c.link === 'attached') linked[c.name] = mon;
      if (join) { (on.more = on.more || []).push({ source: e.id, mon }); logMsg(`⚠️ **${$('charName').value || 'You'} ${verbFor($('charName').value || 'You', 'is')} Attached** (${e.name}, with ${list.map(x => x.mon ? x.mon.srcName : 'another creature').join(', ')}).`); if (G('renderConditions')) renderConditions(); }
      else if (!keep) on.mon = mon;
      got.push(c.name);
    });
    const me = Object.keys(linked).length && attOf(S.conditions, e.id); if (me && me.mon) me.mon.linked = linked;      // what it brings with it (sweep)
    if (got.includes('grappled') && st.eff.escapeDC) logMsg(`🤼 Escape: an action, Strength (Athletics) or Dexterity (Acrobatics) check against **DC ${st.eff.escapeDC}** (the **Escape grapple** button).`);
    if (got.includes('attached')) { const who = $('charName').value || 'You', mon = attOf(S.conditions, e.id).mon, dc = mon.detachDC, dr = mon.drain;
      logMsg(`🦇 ${e.name} is attached to ${who}${got.length > 1 ? ` (${got.filter(k => k !== 'attached').map(cap).join(', ')} while it is)` : ''}.${st.eff.share ? ` Damage dealt to ${e.name} is split: it takes half (rounded down) and ${who} ${verbFor(who, 'takes')} the same.` : ''}`
        + `${dr ? ` ${who} ${verbFor(who, 'takes')} ${dr.dmg.map(d => `${d.dice} ${cap(d.type)}`).join(' + ')} at the start of each of ${dr.of === 'source' ? e.name : who}'s turns while it is.` : ''}${mon.adv ? ` It has Advantage on its attack rolls against ${who}.` : ''}`
        + `${dc || mon.detachFree ? ` Detach: an action by ${who}${mon.detachSelf ? '' : ' or anyone within 5 ft'}, ${dc ? `Strength${mon.detachStr ? '' : ' (Athletics)'} against **DC ${dc}**` : 'no check'} (the **Detach** button).` : ''} It can let go by spending 5 ft of its movement (✕ on its Attached chip).`); }
    if (st.eff.choke && got.includes('blinded') && isOn(S.conditions.attached)) logMsg(`😶‍🌫️ ${e.name} covers ${$('charName').value || 'you'}: suffocating while it is attached. By hand: holding breath comes first (⚠️ Hazards → out of breath or choking).`);
    if (st.eff.wake && got.length) logMsg(st.eff.wake === 'damage' ? `😴 Damage wakes ${$('charName').value || 'you'}; shaking them doesn't (${by}).` : `😴 Damage ends ${by} on ${$('charName').value || 'you'}, and so does an ally within 5 feet who uses an action (the **Wake** button).`);
    return got;
  }
  // Unconscious includes Prone, and Prone stays after waking until they stand up, as at 0 Hit Points (hpChanged in js/combat.js).
  // Set like there: setCondition would roll a rider's save a second time (js/mounts.js).
  M.fallProne = source => { if (isOn(S.conditions.prone) || (window.FX && FX.immuneTo('prone'))) return; S.conditions.prone = { source }; if (G('renderConditions')) renderConditions(); };
  // A lasting spell's note (spellPlan) says what the app rolls later: logged as a reminder, not "by hand".
  const ROLLS = /\(the app rolls it\)\.?$/;
  const noteLine = (e, by, notes) => {
    const t = unhandled((notes || []).filter(n => !ROLLS.test(n))).filter(Boolean).join(' ').trim(); if (t) logMsg(`📜 *${e.name}, ${by}, by hand:* ${t.length > 420 ? t.slice(0, 417) + '…' : t}`);
    (notes || []).filter(n => ROLLS.test(n)).forEach(n => logMsg(`📜 *${e.name}, ${by}:* ${n}`));
  };
  // What the app now does itself instead of "by hand": a lowered Hit Point maximum (Life Drain, a vampire's Bite) and a push.
  const DRAIN = /(?:,? and )?(?:the target's|its) Hit Point maximum decreases by an amount equal to the (?:([A-Z][a-z]+) )?damage taken(, and the [\w -]+? regains Hit Points equal to that amount)?/i;
  // also the packs' wording: "is pushed up to 10 ft away from it", "...horizontally from it", "...away in a straight line", "...if it is Huge or smaller"
  // shortcut: a hero is taken to be Large or smaller (Huge only at Fighter 18, Giant's Might), upgrade if heroes get a size of their own
  // "...Fire damage and be pushed up to 30 ft, and the target has the Prone condition" (a Fire Giant Dreadnought's Shield Charge): "be" too,
  // but not an option's own save ("• 5: Pushing Ray DC 14 STR save or be pushed up to 15 ft": one ray of several stays by hand)
  const PUSH = /(?:,? and |, )?(?:(?:the target|it|a creature) )?(?:is|(?<!\bsave or (?:[^.•]*? )?)be) pushed (?:horizontally )?up to (\d+) (?:feet|ft)(?: (?:straight|directly|horizontally))?(?: away)?(?: in a straight line)?(?: away)?(?: from (?:the [\w -]+?|[\w']+))?(?: if it is (?:Large|Huge) or smaller)?(?=,| and|\.|$)/i;
  // A push that is a sentence of its own in other words: active voice ("If the target is a Medium or smaller creature, the satyr pushes
  // the target up to 10 feet straight away from itself", "And Ulder pushes the target 5 ft away from him") and no "up to" ("It is pushed
  // 60 ft away from the dragon"). Not the monster's choice ("it can push"), a push upward, one on a made save, or one inside a longer text.
  const PUSH2 = /^(?:And )?(?:If the target is an? \w+ or smaller creature, )?(?:(?:It|The target|A creature) is pushed|(?:the [\w -]+?|[A-Z][\w']+) pushes (?:the target|it)) (?:up to )?(\d+) (?:feet|ft)(?: (?:straight|directly))?(?: away)?(?: from (?:the [\w -]+?|[\w']+))?(?: if (?:it is|it's|the target is) (?:Large|Huge) or smaller)?\.?$/i;
  const pushFt = notes => { const p = PUSH.exec((notes || []).join(' ')) || (notes || []).map(n => PUSH2.exec(String(n))).find(Boolean); return p ? +p[1] : 0; };
  const handled = n => { const rest = String(n).replace(DRAIN, '').replace(PUSH, '').replace(PUSH2, ''); return rest !== n && !HAND.test(rest.replace(/has the [\w ,]+ conditions?/g, '').replace(/until the (?:start|end) of [\w' -]+ next turn/gi, '')); };
  // the notes still left to the table, without the part the app did ("pushed 15 feet ... and has Disadvantage" keeps the Disadvantage)
  function unhandled(notes) {
    return (notes || []).filter(n => !handled(n) && !(/swallow|regurgitate/i.test(n) && !/teleport/i.test(n))).map(n => { const rest = String(n).replace(DRAIN, '').replace(PUSH, '').replace(PUSH2, ''); if (rest === n) return n; const t = rest.replace(/^[\s,]*(?:and\s+)?/, ''); return /^has /.test(t) ? `The target ${t}` : t.charAt(0).toUpperCase() + t.slice(1); });
  }
  // After a hero on screen failed the save or took the hit: hurt { total, parts } is the damage they took.
  function applyRiders(e, notes, hurt) {
    const t = (notes || []).join(' '), who = $('charName').value || 'You';
    const d = DRAIN.exec(t);
    if (d && hurt && hurt.total > 0) {
      const parts = hurt.parts || [], all = parts.reduce((n, x) => n + (x.amount || 0), 0), want = d[1] ? d[1].toLowerCase() : '';
      const of = want ? parts.filter(x => String(x.type || '').toLowerCase() === want).reduce((n, x) => n + (x.amount || 0), 0) : all;
      const n = all > 0 ? Math.min(hurt.total, Math.round(hurt.total * of / all)) : (want ? 0 : hurt.total);
      if (n > 0) {
        const mx = $('charMaxHP'), hp = $('charHP'), max = parseInt(mx.value) || 0, cut = Math.min(n, max);
        S.fx = S.fx || {}; S.fx.drained = (parseInt(S.fx.drained) || 0) + cut;
        mx.value = Math.max(1, max - cut); if ((parseInt(hp.value) || 0) > parseInt(mx.value)) hp.value = mx.value;
        let line = `🩸 ${whose(who, 'Your')} **Hit Point maximum drops by ${cut}** (${e.name}'s drain): now ${mx.value}. It comes back with a Long Rest.`;
        if (max - n <= 0) { hp.value = 0; S.deathSaves = S.deathSaves || {}; S.deathSaves.failures = 3; line += `\n☠️ The Hit Point maximum reached 0: **${who} ${verbFor(who, 'dies')}.**`; }
        if (d[2] && live(e)) { const got = Math.min(n, e.maxHp - e.hp); e.hp += got; line += `\n💚 ${e.name} regains **${got}** HP (${e.hp}/${e.maxHp}).`; }
        logMsg(line); if (G('hpChanged')) hpChanged(true); if (G('renderEnemies')) renderEnemies();
      }
    }
    if (SWALLOW.test(t) && (parseInt($('charHP').value) || 0) > 0) swallow(e, t);
    const p = pushFt(notes);
    if (p && (parseInt($('charHP').value) || 0) > 0) {
      let moved = p, map = false; const me = String(P.activeId), MT = window.Mounts;
      try { if (MT && MT.mountOf && MT.mountOf(me)) MT.dismount({ rider: me, free: true, why: 'pushed out of the saddle' }); } catch (x) {}   // a rider is pushed off its mount
      try { if (window.BattleMap && BattleMap.active() && BattleMap.placed(e) && BattleMap.placed(String(P.activeId))) { map = true; moved = BattleMap.pushAway(String(P.activeId), e, p); } } catch (x) { map = false; }
      if (!map) e.dist = (window.Range && Range.dist ? Range.dist(e) : parseInt(e.dist) || 5) + moved;
      logMsg(moved ? `↪️ ${who} ${verbFor(who, 'is')} pushed **${moved} ft** away from ${e.name}${map ? '' : ` (now ${e.dist} ft apart)`}.` : `↪️ ${who} can't be pushed: no room on the map.`);
      try { if (moved && MT && MT.riderOf && MT.riderOf(me)) MT.shaken(me, 'moved'); } catch (x) {}       // a mount moved against its will: its rider saves or falls
    }
  }
  M.riders = applyRiders;
  // ---------- swallowed (Purple Worm, Behir, Remorhaz, Tarrasque) ----------
  // Blinded and Restrained while inside, the grapple ends; acid at the start of each of the monster's turns; enough damage
  // from inside in one turn makes it save or regurgitate everyone (Prone); its death lets them climb out (Prone).
  const SWALLOW = /(?:target is swallowed|swallows the target)/i;
  const setProne = m => { if (m.id === P.activeId) setCondition('prone', true); else { const c = condsOf(m); c.prone = true; } };
  function swallowInfo(t) {
    const dmg = []; const re = /(\d+) \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage/g; const at = t.search(/at the start of each of the/i); const seg = at >= 0 ? t.slice(Math.max(0, t.lastIndexOf('.', at) + 1), at) : ''; let m;
    while ((m = re.exec(seg))) dmg.push({ dice: m[2].replace(/\s/g, ''), type: m[3].toLowerCase() });
    const rg = /takes (\d+) damage or more on a single turn from (?:a|the swallowed) creature[^,]*, the [\w -]+? must succeed on a DC (\d+) Constitution/i.exec(t);
    return { dmg, limit: rg ? +rg[1] : 0, dc: rg ? +rg[2] : 0 };
  }
  function swallow(e, t) {
    const m = memberById(P.activeId); if (!m) return;
    const g = S.conditions.grappled; if (g && typeof g === 'object' && String(g.source) === String(e.id)) { delete S.conditions.grappled; }
    ['blinded', 'restrained'].forEach(k => { setCondition(k, true, e.id); const c = S.conditions[k]; if (c && typeof c === 'object') c.mon = { src: e.id, srcName: e.name, by: 'Swallowed', grp: `${e.id}|swallow`, swallow: 1 }; });
    const info = swallowInfo(t); e.swallow = Object.assign({ ids: [] }, e.swallow || {}, info); if (!e.swallow.ids.includes(m.id)) e.swallow.ids.push(m.id);
    logMsg(`🫃 **${$('charName').value || 'You'} ${verbFor($('charName').value, 'is')} swallowed by ${e.name}**: Blinded and Restrained, Total Cover from everything outside.${info.dmg.length ? ` ${info.dmg.map(d => `${d.dice} ${d.type}`).join(' + ')} at the start of each of its turns.` : ''}${info.limit ? ` ${info.limit}+ damage from inside in one turn: it saves (DC ${info.dc} CON) or spits everyone out.` : ''}`);
    if (G('renderConditions')) renderConditions();
  }
  const inside = (e, mid) => !!(e.swallow && e.swallow.ids.map(String).includes(String(mid)) && isOn(condsOf(memberById(mid) || { id: '', data: {} }).restrained));
  function cleanSwallow(e) { if (e.swallow) e.swallow.ids = e.swallow.ids.filter(id => memberById(id) && inside(e, id)); }
  function swallowTick(e) {
    cleanSwallow(e); const sw = e.swallow; if (!sw || !sw.ids.length || !sw.dmg.length) return;
    const back = P.activeId;
    sw.ids.slice().forEach(id => { const m = memberById(id); if (!m || (typeof memberDead === 'function' && memberDead(m))) return;
      const rolled = sw.dmg.map(d => ({ r: foeDice(d.dice), type: d.type }));
      logMsg(`🫃 ${memberName(m)} is digested inside ${e.name}: ${rolled.map(x => `${x.r.text} ${x.type}`).join(' + ')} = **${rolled.reduce((n, x) => n + x.r.total, 0)}**.`);
      if (m.id !== P.activeId) switchMember(m.id, true);
      const inc = window.FX ? FX.incoming(rolled.map(x => ({ amount: x.r.total, type: x.type })), { attack: false, source: e }) : null, full = rolled.reduce((n, x) => n + x.r.total, 0), take = inc ? inc.total : full;
      if (inc && (inc.notes.length || take !== full)) logMsg(`*${inc.notes.join('; ') || 'features'}: ${memberName(m)} takes **${take}***`);
      if (take > 0) damagePlayer(take, `${e.name}'s stomach`);
    });
    if (back !== P.activeId && memberById(back)) switchMember(back, true);
    if (window.FX) FX.flushAfter();
  }
  // damage dealt to it by a hero inside, this turn
  function swallowHurt(e, n) { if (!e || !e.swallow || !(n > 0) || !inside(e, P.activeId)) return; const k = `${S.combat.round}:${S.combat.turn}`; if (e.swallow.turn !== k) { e.swallow.turn = k; e.swallow.taken = 0; } e.swallow.taken += n; }
  function swallowEndTurn() {
    const k = `${S.combat.round}:${S.combat.turn}`;
    S.enemies.forEach(e => {
      const sw = e.swallow; if (!sw || !live(e) || sw.turn !== k || !sw.limit || sw.taken < sw.limit) return;
      sw.taken = 0;
      const sv = Spells.enemySave(e, 'con', sw.dc, 'damage', false);
      logMsg(`🫃 ${e.name} took ${sw.limit}+ damage from inside this turn: ${sv.line.replace(/^🎯 /, '')}`);
      if (sv.ok) return;
      M.regurgitate(e);
    });
  }
  M.regurgitate = e => {
    if (!e || !e.swallow) return; const ids = e.swallow.ids.slice(); e.swallow.ids = [];
    eachMon((m, k, mon, remove) => { if (mon.swallow && String(mon.src) === String(e.id)) { remove(`${e.name} spits them out`); if (k === 'restrained') setProne(m); } });
    if (ids.length) logMsg(`🤮 ${e.name} **regurgitates** ${ids.map(id => memberById(id) ? memberName(memberById(id)) : '?').join(', ')}: they land Prone nearby.`);
    if (G('renderConditions')) renderConditions(); saveData(); render();
  };

  // Every hero's conditions that came from a monster. fn(member, name, cond.mon, remove())
  function eachMon(fn) {
    P.members.forEach(m => {
      const conds = condsOf(m);
      Object.keys(conds).forEach(k => { const c = conds[k];
        if (k === 'attached' && c && typeof c === 'object') { attList(conds).forEach(x => { const src = x.source; if (x.mon) fn(m, k, x.mon, why => unattach(m, src, why)); }); return; }      // each creature attached
        if (c && typeof c === 'object' && c.mon) fn(m, k, c.mon, why => drop(m, k, why)); });
    });
  }
  // The creatures attached to a hero (conds: their conditions): the Attached state is the first, its .more the others ({ source, mon }).
  const attList = conds => { const c = conds && conds.attached; return !isOn(c) || typeof c !== 'object' ? [] : c.more && c.more.length ? [c, ...c.more] : [c]; };
  const attOf = (conds, src) => attList(conds).find(x => String(x.source) === String(src)) || null;      // monster src's, or null
  // One creature lets go of hero m: the Attached state ends with the last one; before that, the next one takes the first place.
  function unattach(m, src, why) {
    const conds = condsOf(m), c = conds.attached, more = (c && typeof c === 'object' && c.more) || [];
    if (!c || !attOf(conds, src)) return;
    if (!more.length) { drop(m, 'attached', why); return; }
    let gone;
    if (String(c.source) === String(src)) { gone = { mon: c.mon }; const n = more.shift(); c.source = n.source; c.mon = n.mon; }
    else gone = more.splice(more.findIndex(x => String(x.source) === String(src)), 1)[0];
    if (!more.length) delete c.more;
    logMsg(`✅ ${(gone.mon || {}).srcName || 'A creature'} is no longer attached to ${memberName(m)}${why ? ` (${why})` : ''}.`);
    if (m.id === P.activeId && G('renderConditions')) renderConditions();
  }
  // ✕ on one Attached chip of the hero on screen (js/combat.js, when several are attached): that one lets go.
  M.letGo = src => { try { unattach(memberById(P.activeId), src, 'it lets go'); sweep(); if (G('renderConditions')) renderConditions(); if (G('renderPlay')) renderPlay(); saveData(); } catch (x) { console.error('Monsters.letGo', x); } };
  function drop(m, k, why) {
    const conds = condsOf(m); if (!conds[k]) return;
    if (m.id === P.activeId) { delete S.conditions[k]; if (G('renderConditions')) renderConditions(); }
    else delete conds[k];
    logMsg(`✅ ${memberName(m)} is no longer **${cap(k)}**${why ? ` (${why})` : ''}.`);
  }
  // Conditions that can't outlive what they hang on: the grapple that came with them, or the monster that holds them.
  function sweep() {
    let again = true, n = 0;
    while (again && n++ < 6) {
      again = false;
      eachMon((m, k, mon, remove) => {
        const src = foe(mon.src), conds = condsOf(m);
        if (mon.link && !isOn(conds[mon.link])) { remove(`${cap(mon.link)} ended`); again = true; }
        else if (mon.link === 'attached' && !attOf(conds, mon.src)) {      // its attacher let go: another that brought it too keeps it, else it ends
          const o = attList(conds).find(x => x.mon && x.mon.linked && x.mon.linked[k]);
          if (o && conds[k] && typeof conds[k] === 'object') { conds[k].source = o.source; conds[k].mon = o.mon.linked[k]; } else remove(`${mon.srcName || 'its source'} let go`);
          again = true;
        }
        else if (!live(src) && (k === 'grappled' || k === 'attached' || mon.conc || String(mon.of) === String(mon.src))) { remove(`${mon.srcName || 'its source'} is out of the fight`); again = true; }
        else if (mon.swallow && !live(src)) { remove(`${mon.srcName || 'the creature'} is dead: they climb out of the corpse with their movement, exiting Prone`); if (k === 'restrained') setProne(m); again = true; }
      });
    }
    if (n > 1) { saveData(); }
    M.concCheck();
  }
  // A monster's Concentration (2024 rules): e.conc = { spell }. It ends at 0 HP, when the monster is Incapacitated, when it casts
  // another Concentration spell, or on a failed Constitution save after damage (DC 10 or half the damage, up to 30).
  // Ending it takes that spell's conditions off the heroes. quiet: return the log line instead of logging it.
  function endConc(e, why, quiet) {
    const c = e && e.conc; if (!c) return '';
    delete e.conc;
    eachMon((m, k, mon, remove) => { if (mon.conc && String(mon.src) === String(e.id) && mon.by === c.spell) remove(`${e.name}'s ${c.spell} ends`); });
    S.enemies.forEach(x => Object.entries(x.conditions || {}).forEach(([k, v]) => { if (v && v.conc === c.spell && String(v.source) === String(e.id)) delete x.conditions[k]; }));
    P.members.forEach(m => { const l = fxOf(m.id), k = l.filter(x => x.foeZone && String(x.source) === String(e.id)); k.forEach(x => l.splice(l.indexOf(x), 1)); });   // Spirit Guardians' half Speed
    const line = `🧠 ${e.name}'s **${c.spell}** ends${why ? ` (${why})` : ''}.`;
    if (!quiet) logMsg(line);
    if (G('renderConditions')) renderConditions();
    saveData(); render(); return line;
  }
  M.endConc = (e, why) => { try { return endConc(e, why); } catch (x) { console.error('Monsters.endConc', x); return ''; } };
  // after a foe takes damage: returns the text to add to the damage line
  function concDamage(e, taken) {
    if (!e || !e.conc) return '';
    if (!live(e)) return endConc(e, 'dropped to 0 HP', true);
    if (incapFoe(e)) return endConc(e, cap(INCAP.find(k => isOn((e.conditions || {})[k]))), true);
    if (taken <= 0 || !window.Spells || !Spells.enemySave) return '';
    const dc = Math.min(30, Math.max(10, Math.floor(taken / 2)));
    const sv = Spells.enemySave(e, 'con', dc, 'damage', false);
    const line = `🧠 Concentration (${e.conc.spell}): ${sv.line.replace(/^🎯 /, '')}`;
    return sv.ok ? `\n${line}: kept.` : `\n${line}\n${endConc(e, 'failed save', true)}`;
  }
  M.sweep = () => { try { sweep(); } catch (x) { console.error('Monsters.sweep', x); } };
  // Magical sleep (the Sleep spell, Sleep Breath) ends on hero mid. With nobody left under the spell its caster has nothing to
  // concentrate on, as with a hero's own Sleep (Spells.concFreed).
  const asleep = (m, ok = () => true) => hpOf(m) > 0 && Object.values(condsOf(m)).some(c => c && c.mon && c.mon.wake && ok(c.mon));
  // Who a foe goes for: not a hero its own side put to sleep (an attack would wake them) while anyone else is there to fight. With only
  // sleepers left it attacks them, with the Advantage and Critical Hits that Unconscious gives. A hero asleep from their own side's poison is fair game.
  const ours = m => asleep(m, mon => S.enemies.some(x => String(x.id) === String(mon.src)));
  const spare = M.spare = targets => { const up = targets.filter(m => !ours(m)); return up.length ? up : targets; };
  function wakeHero(mid, why) {
    const ended = []; eachMon((m, k, mon, remove) => { if (mon.wake && String(m.id) === String(mid)) { remove(why); ended.push(mon); } });
    ended.forEach(x => {
      const e = foe(x.src); if (!e || !e.conc || e.conc.spell !== x.by) return;
      let held = false; eachMon((m, k, mon) => { if (mon.conc && mon.by === x.by && String(mon.src) === String(x.src)) held = true; });
      if (!held) endConc(e, `no creature is under ${x.by} any more`);
    });
    if (ended.length) { sweep(); saveData(); }
    return ended.length > 0;
  }
  // The hero on screen takes damage.
  M.hurt = () => { try { wakeHero(P.activeId, 'woken by damage'); } catch (x) { console.error('Monsters.hurt', x); } };
  // Minutes pass outside the turns (js/poisons.js): sleep and its poison run out, on the hero on screen (who: their name) or a foe.
  M.wear = (conds, who, minutes) => {
    Object.keys(conds || {}).forEach(k => { const c = conds[k]; if (!c || !c.mins) return; c.mins -= minutes; if (c.mins > 0) return; delete conds[k]; logMsg(`⌛ ${who} ${verbFor(who, 'is')} no longer **${cap(k)}** (its time is up).`); });
  };
  // A creature's turn starts or ends: Recharge rolls, timed conditions and repeated saves.
  M.tick = (id, when) => {
    try {
      if (when === 'start' && !isMemberId(id)) { rollRecharge(foe(id)); const le = foe(id); if (le && le.leg) le.leg = { used: 0, once: {} }; traitTurnStart(le); }
      const due = [];
      eachMon((m, k, mon) => { if (mon.when === when && String(mon.of) === String(id)) due.push({ m, k, mon }); });
      const groups = {};
      due.forEach(x => { if (x.mon.skip) { x.mon.skip = 0; return; } const g = `${x.m.id}|${x.mon.grp}`; (groups[g] = groups[g] || []).push(x); });
      Object.values(groups).forEach(list => {
        const m = list[0].m, rep = (list.find(x => x.mon.rep) || {}).mon;
        if (!rep) { list.forEach(x => { x.mon.turns = (x.mon.turns || 1) - 1; if (x.mon.turns <= 0) drop(m, x.k); }); return; }
        if (hpOf(m) <= 0 && !['petrified'].includes(list[0].k)) { /* a dying hero still repeats the save */ }
        if (m.id !== P.activeId) switchMember(m.id, true);
        const src = foe(rep.src) || { name: rep.srcName, id: rep.src };
        const sv = pcSave(rep.rep.abil, rep.rep.dc, `${rep.by}, again`, null, !!rep.rep.spell, list.map(x => x.k));
        if (sv.ok) { list.forEach(x => drop(m, x.k, 'save made')); return; }
        if (rep.rep.mode === 'next') {
          if (rep.rep.second) {
            list.forEach(x => { delete S.conditions[x.k]; });
            const got = applyConds(src, rep.by, { abil: rep.rep.abil, dc: rep.rep.dc }, rep.rep.second, { hp: hpOf(m) });
            list.forEach(x => { if (!got.includes(x.k) && !isOn(S.conditions[x.k])) logMsg(`*${cap(x.k)} gives way to ${got.map(cap).join(', ') || 'the second failure'}.*`); });
            noteLine(src, `${rep.by} (second failure)`, rep.rep.second.eff.notes);
            if (G('renderConditions')) renderConditions();
          }
          return;
        }
        list.forEach(x => { if (!x.mon.rep) return; x.mon.rep.left = (x.mon.rep.left || 10) - 1; if (x.mon.rep.left <= 0) drop(m, x.k, 'a minute has passed'); });
      });
      sweep();
      if (due.length) saveData();
      if (when === 'end' && !isMemberId(id)) auraDamage(foe(id));                       // Fire Aura, Heat Aura
      if (when === 'end' && !isMemberId(id) && S.combat.active) foeZoneTick(foe(id));     // its own side in a Moonbeam
      if (when === 'start' && !isMemberId(id) && S.combat.active) foeStartAuras(foe(id));  // and in a Stench
      if (when === 'end' && isMemberId(id) && S.combat.active) { swallowEndTurn(); laterTick(id); zoneTick(id); }   // Acid Arrow's later damage; Spirit Guardians, Moonbeam
      if (when === 'start' && isMemberId(id) && S.combat.active) heldTick(id);          // a Trapper's Smother: damage while it holds them
      if (when === 'start' && S.combat.active) drainTick(id);                             // a Stirge's (its turn), a leech's (the hero's)
      if (when === 'start' && isMemberId(id) && S.combat.active) startOfTurnAuras(id);  // Stench, Fear Aura
      // right after a hero's turn, an Auto legendary creature takes one Legendary Action
      if (when === 'end' && isMemberId(id) && P.autoMonsters && S.combat.active) S.enemies.filter(live).forEach(e => { try { autoLegendary(e, id); } catch (x) { console.error('Monsters.autoLegendary', x); } });
    } catch (x) { console.error('Monsters.tick', x); }
  };
  // "Until the grapple ends, the target takes N at the start of each of its turns": rolled while that foe is up and still holds them.
  // As in a stomach (swallowTick): one lot of damage whatever its types, and a hero at 0 Hit Points still takes it.
  function heldTick(mid) {
    const m = memberById(mid), g = m && condsOf(m).grappled, mon = g && typeof g === 'object' && g.mon, e = mon && mon.dmg && foe(mon.src);
    if (!live(e) || (typeof memberDead === 'function' && memberDead(m))) return;
    hurtHeld(m, e, mon, `🤼 ${e.name} still holds ${memberName(m)} (${mon.by})`, mon.dmg);
  }
  function hurtHeld(m, e, mon, head, dmg) {
    const rolled = dmg.map(d => ({ r: foeDice(d.dice), type: d.type })), full = rolled.reduce((n, x) => n + x.r.total, 0);
    logMsg(`${head}: ${rolled.map(x => `${x.r.text} ${x.type}`).join(' + ')} = **${full}**.`);
    if (m.id !== P.activeId) switchMember(m.id, true);
    const inc = window.FX ? FX.incoming(rolled.map(x => ({ amount: x.r.total, type: x.type })), { attack: false, source: e }) : null, take = inc ? inc.total : full;
    if (inc && (inc.notes.length || take !== full)) logMsg(`*${inc.notes.join('; ') || 'features'}: ${memberName(m)} takes **${take}***`);
    if (take > 0) damagePlayer(take, `${e.name}'s ${mon.by}`);
    if (window.FX) FX.flushAfter();
    saveData(); return take;
  }
  // An attach's "...takes 5 (2d4) Necrotic damage at the start of each of the stirge's turns" (or of the hero's): rolled when that turn
  // starts (id), while the monster is up and still attached, as heldTick does for a grapple.
  function drainTick(id) {
    const due = []; eachMon((m, k, mon) => { if (k === 'attached' && mon.drain && String(mon.drain.of === 'source' ? mon.src : m.id) === String(id)) due.push({ m, mon }); });
    due.forEach(({ m, mon }) => { const e = foe(mon.src); if (live(e) && !memberDead(m)) hurtHeld(m, e, mon, `🦇 ${e.name} is attached to ${memberName(m)} (${mon.by})`, mon.drain.dmg); });
  }
  // The heroes e is attached to now (living, its Attached state).
  const attachedTo = e => P.members.filter(m => !memberDead(m) && attOf(condsOf(m), e.id));
  // An action that drains the creature it is attached to, with no roll: a Giant Tick's (bgg) "Blood Drain. It deals 10 (2d6+3) Necrotic
  // damage to one creature it is physically attached to, provided that creature isn't a Construct or an Undead, or 17 (4d6+3) Necrotic
  // damage if it is a Giant. it regains HP equal to the damage dealt."
  // shortcut: a hero is taken to be neither a Construct, an Undead nor a Giant; upgrade if heroes get a creature type
  const DRAIN_ACT = /\bdeals \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage to (?:one|the|a) creature (?:it|the [\w -]+?) is (?:physically )?attached to\b/i;
  const drainAct = e => { const a = ((def(e) || {}).actions || []).find(x => x.toHit === undefined && !x.save && DRAIN_ACT.test(x.text || '')); if (!a) return null;
    const d = DRAIN_ACT.exec(a.text); return { name: a.name, dmg: [{ dice: d[1].replace(/\s/g, ''), type: d[2].toLowerCase() }], heal: /\bregains (?:HP|Hit Points) equal to the damage dealt\b/i.test(a.text) }; };
  // Its drain action on the hero it is attached to (its card's button, or its Auto turn): the damage, then the Hit Points it regains.
  M.drainWhy = e => { const d = live(e) && drainAct(e); if (!d) return null; const r = enemyRestrictions(e); return r.blocked.action ? `it can't act (${r.blocked.action})` : !attachedTo(e).length ? 'it is attached to no one' : actionWhy(e, { name: d.name, slot: 'action' }) || ''; };
  M.drain = id => {
    try {
      const e = foe(id), d = e && drainAct(e), why = d ? M.drainWhy(e) : null; if (!d) return false;
      if (why) { logMsg(`🚫 ${e.name} can't use ${d.name}: ${why}.`); return false; }
      const m = attachedTo(e)[0], back = P.activeId, take = hurtHeld(m, e, { by: d.name }, `🦇 **${e.name}: ${d.name}** on ${memberName(m)}`, d.dmg);
      if (back !== P.activeId && memberById(back)) switchMember(back, true);
      const got = d.heal ? Math.min(take, e.maxHp - e.hp) : 0; if (got > 0) { e.hp += got; logMsg(`💚 ${e.name} regains **${got}** HP (${e.hp}/${e.maxHp}).`); }
      M.useAction(e, d.name); saveData(); render(); if (typeof renderEnemies === 'function') renderEnemies();
      return true;
    } catch (x) { console.error('Monsters.drain', x); return false; }
  };
  // An Auto turn (js/party.js, solo/dm.js) of a foe attached to a hero whose every attack its attach rules out (a Stirge's or a Giant
  // Tick's Proboscis, a sorrowsworn's every attack): the heroes it is on, else null. A Darkmantle can still Crush its hero: null.
  M.attachedOnly = (e, targets) => {
    try {
      const on = live(e) ? attachedTo(e) : []; if (!on.length) return null;
      const atks = e.attacks || [];
      return atks.some(a => M.attackReady(e, a) && (targets || []).some(m => !holdWhy(e, a, m.id))) ? null : on;
    } catch (x) { console.error('Monsters.attachedOnly', x); return null; }
  };
  // ...and that turn: its drain action when it has one (a Giant Tick's Blood Drain), else it holds on (its drain, if any, came at the start of its turn).
  M.attachedTurn = e => {
    if (drainAct(e) && !M.drainWhy(e)) return M.drain(e.id);
    logMsg(`🦇 ${e.name} stays attached to ${attachedTo(e).map(m => memberName(m)).join(' and ')} and makes no attack this turn.`);
    M.useAction(e, 'staying attached'); return true;
  };
  // The fight is over: what was counted in turns ends with it.
  M.endCombat = () => {
    try {
      eachMon((m, k, mon, remove) => { if (mon.turns || mon.rep || k === 'grappled' || k === 'attached' || mon.link === 'grappled') remove('the fight is over'); });
      S.enemies.forEach(e => { delete e.later; if (e.swallow && e.swallow.ids.length) M.regurgitate(e); });
      sweep();
    } catch (x) { console.error('Monsters.endCombat', x); }
  };

  // ------------------------------------------------------------------
  // USING A SAVE ABILITY on one or more heroes
  // ------------------------------------------------------------------
  const needsMet = (e, ab, m) => {
    const n = ab.needs; if (!n) return true; const c = condsOf(m);
    if (n.by) return n.by.some(k => isOn(c[k]) && typeof c[k] === 'object' && String(c[k].source) === String(e.id));
    if (n.any) return n.any.some(k => isOn(c[k]));
    if (n.hp0) return hpOf(m) <= 0;
    return true;
  };
  const needsText = ab => { const n = ab.needs; return !n ? '' : n.by ? `${n.by.map(cap).join(' or ')} by it` : n.any ? `${n.any.slice(0, 3).map(cap).join(', ')}…` : 'at 0 HP'; };
  const distTo = (e, mid) => { try { return window.Range && Range.dist ? Range.dist(e, mid) : 0; } catch (x) { return 0; } };
  const inRange = (e, ab, mid) => {
    if (ab.range === Infinity || !window.Range) return true;
    try { if (Range.foeInRange) return !!Range.foeInRange(e, { kind: 'ranged', range: [ab.range, ab.range] }, mid); } catch (x) {}
    return distTo(e, mid) <= ab.range;
  };
  M.inRange = inRange;
  // opts.trait: not an action (an aura, a Death Burst), so nothing is spent and a dead creature can still burst; opts.onSave(member, ok)
  function use(e, ab, mids, opts = {}) {
    if (!e || !ab || (e.hp <= 0 && !opts.trait)) return false;
    if (ab.spellKind === 'attack') return castAttack(e, ab, mids);
    if (ab.spellKind === 'darts') return castDarts(e, ab, mids);
    const r = opts.trait ? { blocked: {}, cantAttack: [] } : enemyRestrictions(e); const why = r.blocked[ab.slot === 'bonus' ? 'bonus' : 'action'];
    if (why) { logMsg(`🚫 ${e.name} can't use ${ab.name}: ${why}.`); return false; }
    const st = stateOf(e, ab); if (!st.ready) { logMsg(`🚫 ${e.name} can't use ${ab.name}: ${st.why}.`); return false; }
    const aw = opts.trait ? null : actionWhy(e, ab); if (aw) { logMsg(`🚫 ${e.name} can't use ${ab.name}: ${aw}.`); return false; }
    const list = mids.map(id => memberById(id)).filter(Boolean).filter(m => !(typeof memberDead === 'function' && memberDead(m))), pals = alliesOf(mids);
    if (!list.length && !pals.length) { logMsg(`🚫 ${ab.name}: nobody to use it on.`); return false; }
    const charmer = list.find(m => !canAttackTarget(r, m.id));
    if (charmer && list.length === 1 && !pals.length) { logMsg(`🚫 ${e.name} can't use ${ab.name} on ${memberName(charmer)}: ${cantAttackWhy(r, charmer.id)}.`); return false; }
    if (!opts.trait) spendAction(e, ab);      // a countered spell still took its action
    if (ab.spell && !opts.trait && window.Counter && Counter.attempt(e, ab)) { saveData(); render(); return true; }      // Counterspell (js/counterspell.js)
    if (ab.spell && !opts.trait && slowFails(e, ab)) { spendUse(e, ab); saveData(); render(); return true; }
    spendUse(e, ab);
    if (ab.spell && ab.conc && !(e.conc && e.conc.spell === ab.name)) { if (e.conc) endConc(e, `casting ${ab.name}`); e.conc = { spell: ab.name }; }
    if (ab.zone && ab.zone.enter && e.conc && e.conc.spell === ab.name) { castEmanation(e, ab); noteLine(e, ab.name, ab.fail.eff.notes); saveData(); render(); return true; }
    const eff = ab.fail.eff;
    const rolled = eff.damage.map(d => { const x = foeDice(d.dice); return { total: x.total, text: x.text, type: d.type, gate: d.gate }; });
    const lines = [`${ab.spell ? '🔮' : ab.area ? '💥' : '✴️'} **${e.name}: ${ab.name}**${ab.tag ? ` (${ab.tag})` : ''}${ab.slot === 'bonus' ? ' · Bonus Action' : ''}: ${ABILITY_NAMES[ab.abil] || ab.abil} save **DC ${ab.dc}**${ab.who ? `, ${ab.who}` : ''}.`];
    if (rolled.length) lines.push(`Damage on a failure: ${rolled.map(x => `${x.text} ${x.type}`).join(' + ')} = **${rolled.reduce((s, x) => s + x.total, 0)}**${ab.rider ? ' (dealt whatever the save)' : ab.half ? ' (half on a success)' : ''}`);
    logMsg(lines.join('\n'));
    const saves = () => {
      list.forEach(m => { if (canAttackTarget(r, m.id)) { const ok = hit(e, ab, m, rolled); if (opts.onSave && ok !== undefined) opts.onSave(m, ok); } });
      pals.forEach(x => { const ok = hitFoe(e, ab, x, rolled); if (opts.onSave && ok !== undefined) opts.onSave(x, ok); });
    };
    // an area: cover from its point of origin on the map (js/areas.js), not from the foe
    if (ab.area && window.Areas && Areas.withFoeOrigin) Areas.withFoeOrigin(e, ab, list.filter(m => canAttackTarget(r, m.id)).map(m => m.id).concat(pals.map(x => x.id)), saves); else saves();
    if (ab.zone && e.conc && e.conc.spell === ab.name) e.conc.zone = { radius: ab.zone.radius, inside: ab.zone.radius ? [] : list.filter(m => canAttackTarget(r, m.id)).map(m => m.id).concat(pals.map(x => x.id)) };
    noteLine(e, ab.name, eff.notes);
    if (window.FX) FX.flushAfter();
    saveData(); render();
    return true;
  }
  function hit(e, ab, m, rolled) {
    if (m.id !== P.activeId) switchMember(m.id);
    const who = $('charName').value || 'You';
    const fromPoint = window.Areas && Areas.foeCover ? Areas.foeCover('e:' + e.id, m.id) : null;     // an area's point of origin (js/areas.js)
    try { if (!/Emanation/i.test(ab.who) && (fromPoint !== null ? fromPoint === 'total' : window.Terrain && Terrain.total && Terrain.total(e, m.id))) { logMsg(`🧱 ${who} ${verbFor(who, 'has')} **Total Cover** from ${e.name}: ${ab.name} can't reach.`); return; } } catch (x) {}
    const proof = sleepProof(ab); if (proof) { logMsg(`🛡️ ${who} ${verbFor(who, proof)}: automatically ${verbFor(who, 'succeeds')} on the save against **${ab.name}**.`); return true; }
    const sv = pcSave(ab.abil, ab.dc, ab.name, e, !!ab.spell, (((ab.fail || {}).eff || {}).conds || []).map(c => c.name));
    const hp0 = parseInt($('charHP').value) || 0, ctx = { hp: hp0 };
    let parts = rolled.filter(x => gateOk(x.gate, ctx)).map(x => ({ amount: sv.ok && !ab.rider ? (ab.half ? Math.floor(x.total / 2) : 0) : x.total, type: x.type }));   // rider: Heat Metal, Searing Smite
    const notes = [];
    // Evasion: a DEX save for half damage does nothing on a success and half on a failure
    let prof = null; try { prof = window.FX && FX.profile ? FX.profile() : null; } catch (x) { prof = null; }
    if (parts.length && ab.abil === 'dex' && ab.half && prof && prof.evasion && !pcRestrictions().blocked.action) { parts = parts.map(x => ({ amount: sv.ok ? 0 : Math.floor(x.amount / 2), type: x.type })); notes.push(`Evasion: ${sv.ok ? 'no damage' : 'half damage'}`); }
    const full = parts.reduce((s, x) => s + x.amount, 0);
    let lastTake = 0, lastParts = parts;
    if (full > 0) {
      const inc = window.FX ? FX.incoming(parts, { attack: false, source: e }) : null;
      const take = inc ? inc.total : full; lastTake = take; if (inc && inc.parts) lastParts = inc.parts;
      const why = [...notes, ...(inc ? inc.notes : [])];
      if (inc && inc.lines.length) logMsg(inc.lines.join('\n'));
      if (why.length || take !== full) logMsg(`*${why.join('; ') || 'features'}: ${who} ${verbFor(who, 'takes')} **${take}***`);
      if (take > 0) damagePlayer(take, `${e.name}'s ${ab.name}`);
    } else if (notes.length) logMsg(`*${notes.join('; ')}*`);
    if (sv.ok) return true;
    if (ab.later) addLater(e, ab.name, ab.later, m.id);
    applyRiders(e, ab.fail.eff.notes, { total: full > 0 ? lastTake : 0, parts: lastParts });
    const hpNow = parseInt($('charHP').value) || 0;
    if (eff_hp(ab) && hp0 <= eff_hp(ab).max && hpNow > 0) {
      if (eff_hp(ab).then === 'zero') { logMsg(`💀 ${who} ${verbFor(who, 'has')} ${eff_hp(ab).max} Hit Points or fewer: **${verbFor(who, 'drops')} to 0 Hit Points**.`); damagePlayer(hpNow, `${e.name}'s ${ab.name}`); }
      else logMsg(`☠️ ${who} ${verbFor(who, 'has')} ${eff_hp(ab).max} Hit Points or fewer: the stat block says the target **dies**. Apply it by hand.`);
    }
    if ((parseInt($('charHP').value) || 0) <= 0) return false;                  // down: no point stacking conditions on top
    applyConds(e, ab.name, { abil: ab.abil, dc: ab.dc, spell: !!ab.spell }, failed(ab.fail, sv, ab.dc), ctx);
    return false;
  }
  // The foes among the ids given to use(): its own side, caught in its area on the map.
  const alliesOf = ids => (ids || []).filter(id => !isMemberId(id)).map(foe).filter(live);
  // Their save, the damage (Resistances and the rest count) and the conditions, which end as they do on a hero: at a turn (FX.tick),
  // with a repeated save (a hold, js/spellrules.js) or with the caster's Concentration (endConc).
  function hitFoe(e, ab, x, rolled) {
    if (!live(x)) return;
    const st = ab.fail, sv = Spells.enemySave(x, ab.abil, ab.dc, rolled.length && !st.eff.conds.length ? 'damage' : 'effect', !!ab.spell, e), by = {};
    rolled.forEach(d => { const n = !sv.ok || ab.rider ? d.total : ab.half ? Math.floor(d.total / 2) : 0; if (n) by[d.type] = (by[d.type] || 0) + n; });
    const n = Object.values(by).reduce((s, v) => s + v, 0);
    logMsg(`${sv.line}${n ? `\n💥 ${damageEnemyTyped(x, n, by, { magical: true })}` : ''}`);      // not `spell`: that is the hero's (Elemental Adept)
    if (sv.ok || !live(x)) return sv.ok;
    const p = pushFt(st.eff.notes), moved = p ? BattleMap.pushAway(x, e, p) : 0;
    if (moved) logMsg(`↪️ ${x.name} is pushed **${moved} ft** away from ${e.name}.`);
    // a grapple on its own side is let go at once (no action needed): Whelm, Engulf. The damage stays.
    const held = st.eff.conds.filter(c => c.name === 'grappled' || c.link === 'grappled');
    if (held.length) logMsg(`🤲 ${e.name} lets go of ${x.name}: no ${held.map(c => cap(c.name)).join(' or ')}.`);
    const got = st.eff.conds.filter(c => !held.includes(c) && !isOn((x.conditions || {})[c.name]) && setEnemyCondition(x.id, c.name, true, e.id));
    if (st.repeat && got.length) (x.spellHolds = x.spellHolds || []).push({ spell: ab.name, by: e.id, save: ab.abil, dc: ab.dc, magic: !!ab.spell, repeat: true, rounds: 10, conds: got.map(c => c.name),
      second: st.second ? { conds: st.second.eff.conds.map(c => c.name), repeat: !!st.second.repeat, wake: !!st.second.eff.wake } : null });
    else got.forEach(c => {
      const on = x.conditions[c.name], u = c.until; if (st.eff.conc) on.conc = ab.name; if (!u) return;
      const of = u.of === 'source' ? e.id : x.id;
      Object.assign(on, { fxTurns: u.turns + (u.when === 'end' && !u.now && String(of) === String(curId()) ? 1 : 0), tick: u.when, of });      // "its next turn" said on that turn: the one after this
    });
    return false;
  }
  const eff_hp = ab => ab.fail.eff.hp;
  const failed = (st, sv, dc) => (st.by5 && sv && sv.total <= dc - 5 ? st.by5 : st);      // "Failure by 5 or More"
  // ---------- a monster spell's damage that comes later, and its lasting area ----------
  function addLater(e, spell, later, mid) {
    e.later = (e.later || []).filter(x => !(x.mid === mid && x.spell === spell));
    e.later.push({ mid, spell, dice: later.dice, type: later.type, skip: String(curId()) === String(mid) ? 1 : 0 });
    logMsg(`⏳ ${memberName(memberById(mid))} takes ${later.dice} ${later.type} more from ${e.name}'s ${spell} at the end of their next turn.`);
  }
  function hurtMember(m, e, amount, type, label) {
    if (m.id !== P.activeId) switchMember(m.id, true);
    const inc = window.FX ? FX.incoming([{ amount, type }], { attack: false, source: e }) : null, take = inc ? inc.total : amount;
    if (inc && (inc.notes.length || take !== amount)) logMsg(`*${inc.notes.join('; ') || 'features'}: ${memberName(m)} takes **${take}***`);
    if (take > 0) damagePlayer(take, label);
  }
  function laterTick(mid) {
    S.enemies.forEach(e => {
      if (!e.later || !e.later.length) return;
      e.later = e.later.filter(x => {
        if (String(x.mid) !== String(mid)) return true;
        if (x.skip) { x.skip = 0; return true; }
        const m = memberById(mid); if (!m || (typeof memberDead === 'function' && memberDead(m))) return false;
        const r = foeDice(x.dice); logMsg(`⏳ **${e.name}'s ${x.spell}**: ${r.text} = **${r.total}** ${x.type} at the end of ${memberName(m)}'s turn.`);
        hurtMember(m, e, r.total, x.type, `${e.name}'s ${x.spell}`);
        return false;
      });
    });
  }
  function zoneTick(mid) {
    const m = memberById(mid); if (!m || !memberUp(m)) return;
    S.enemies.forEach(e => {
      const z = e.conc && e.conc.zone; if (!z || !live(e)) return;
      const inside = z.radius ? distTo(e, mid) <= z.radius : z.inside.map(String).includes(String(mid)); const ab = zonePlan(e);
      if (ab && ab.zone.slow) heroSlow(e, ab, mid, inside && memberUp(m));
      if (!inside || !memberUp(m) || !ab || (ab.zone.once && !onceOk(z, mid))) return;
      logMsg(`🌀 ${memberName(m)} ends their turn in ${e.name}'s **${ab.name}**.`);
      const rolled = ab.fail.eff.damage.map(d => { const x = foeDice(d.dice); return { total: x.total, text: x.text, type: d.type }; });
      if (ab.zone.save) { logMsg(`Damage on a failure: ${rolled.map(x => `${x.text} ${x.type}`).join(' + ')} = **${rolled.reduce((n, x) => n + x.total, 0)}**${ab.half ? ' (half on a success)' : ''}`); hit(e, ab, m, rolled); }
      else rolled.forEach(x => { logMsg(`${x.text} = **${x.total}** ${x.type}.`); hurtMember(m, e, x.total, x.type, `${e.name}'s ${ab.name}`); });
    });
    if (window.FX) FX.flushAfter();
  }
  // A foe ends its turn in another foe's lasting area: in the creatures it caught when cast (Moonbeam), or within an Emanation's
  // radius on the map (foeGap: null off the map). A spell that spares its caster's companions (Spirit Guardians) spares it.
  // shortcut: a foe caught in a placed area stays in it until its chip's ✕ takes it out (M.leaveZone), as a hero does; the map doesn't move it out.
  function foeZoneTick(x) {
    if (!live(x)) return;
    S.enemies.forEach(e => {
      const z = e.conc && e.conc.zone; if (!z || e === x || !live(e) || !live(x)) return;
      const d = z.radius ? foeGap(e, x) : null, inside = z.radius ? d !== null && d <= z.radius : z.inside.map(String).includes(String(x.id)); if (!inside) return;
      const ab = zonePlan(e); if (!ab || (window.Areas && Areas.sparesFoe(ab, x)) || (ab.zone.once && !onceOk(z, x.id))) return;
      logMsg(`🌀 ${x.name} ends its turn in ${e.name}'s **${ab.name}**.`);
      const rolled = ab.fail.eff.damage.map(dd => { const r = foeDice(dd.dice); return { total: r.total, text: r.text, type: dd.type }; });
      if (ab.zone.save) { logMsg(`Damage on a failure: ${rolled.map(r => `${r.text} ${r.type}`).join(' + ')} = **${rolled.reduce((n, r) => n + r.total, 0)}**${ab.half ? ' (half on a success)' : ''}`); hitFoe(e, ab, x, rolled); }
      else rolled.forEach(r => logMsg(`${r.text} = **${r.total}** ${r.type}.\n💥 ${damageEnemyTyped(x, r.total, r.type, { magical: true })}`));
    });
  }
  // A foe starts its turn within another foe's aura that any creature there saves against (a Ghast's Stench), on the map.
  // Not a reaction (Unnerving Gaze) and not one aimed at enemies or creatures of its choice.
  function foeStartAuras(x) {
    if (!live(x)) return;
    S.enemies.filter(live).forEach(e => {
      const T = e !== x && traitsOf(e); if (!T) return;
      T.starts.forEach(s => {
        if (s.rx || (s.needsAct && incapFoe(e)) || !live(x) || /enem|choice/i.test(s.ab.who || '') || (window.Areas && Areas.sparesFoe(s.ab, x))) return;
        const d = foeGap(e, x); if (d === null || d > s.ab.range) return;
        const im = (e.immuneTo || {})[s.name] || []; if (im.map(String).includes(String(x.id))) return;
        use(e, s.ab, [x.id], { trait: true, onSave: (y, ok) => { if (ok && s.immune) { e.immuneTo = e.immuneTo || {}; (e.immuneTo[s.name] = e.immuneTo[s.name] || []).push(y.id); logMsg(`*${y.name} is immune to ${e.name}'s ${s.name} from now on.*`); } } });
      });
    });
  }
  const zonePlan = e => (castingOf(e) || { spells: [] }).spells.map(s => s.plan).find(p => p.name === (e.conc || {}).spell) || null;
  const turnKey = () => (S.combat.active ? `${S.combat.round}:${S.combat.turn}` : '');
  const onceOk = (z, id) => { const k = turnKey(), o = z.once || (z.once = {}); if (k && o[id] === k) return false; o[id] = k; return true; };
  // Where each creature is from a foe's Emanation: heroes up, and the foes it doesn't spare (on the map). { id: feet }
  function zoneGaps(e, ab) {
    const out = {};
    P.members.forEach(m => { if (memberUp(m)) out[m.id] = distTo(e, m.id); });
    S.enemies.forEach(x => { if (x === e || !live(x) || (window.Areas && Areas.sparesFoe(ab, x))) return; const d = foeGap(e, x); if (d !== null) out[x.id] = d; });
    return out;
  }
  // A hero's half Speed in a foe's Spirit Guardians: an effect on the hero while they are in it. In or out on their own turn (gap: their
  // distance before and after the move, from zoneMoves), the turn's movement is rescaled once the move is done (SpellFX.halfMoved).
  const fxOf = id => (id === P.activeId ? S.effects : ((memberById(id) || {}).data || {}).effects) || [];
  function heroSlow(e, ab, mid, on, gap) {
    if (!window.Spells || !Spells.effectsOf) return;
    const has = fxOf(mid).find(x => x.foeZone && String(x.source) === String(e.id));
    if (on && !has) Spells.effectsOf(mid).push({ name: ab.name, mods: { speedMult: 0.5 }, source: e.id, foeZone: true, rounds: null });
    if (!on && has) { const l = Spells.effectsOf(mid); l.splice(l.indexOf(has), 1); if (S.combat.active) logMsg(`🚶 ${memberName(memberById(mid))} is out of ${e.name}'s **${ab.name}**: Speed back.`); }
    const mine = () => S.combat.active && String(curId()) === String(mid) && mid === P.activeId && window.Battle && Battle.turn;
    if (on !== !!has && gap && mine() && window.SpellFX && SpellFX.halfMoved) SpellFX.halfMoved(on, gap, ab.zone.radius, () => (mine() ? Battle.turn() : null), 'move');
  }
  // Cast (SRD 5.2.1): the spirits fill the Emanation; a creature already in it makes no save now.
  function castEmanation(e, ab) {
    const z = e.conc.zone = { radius: ab.zone.radius, inside: [], once: (e.conc.zone && e.conc.zone.once) || {} }; z.d = zoneGaps(e, ab);   // a second cast keeps this turn's saves
    const dmg = ab.fail.eff.damage.map(d => `${d.dice} ${d.type}`).join(' + ');
    logMsg(`🔮 **${e.name}: ${ab.name}** (${ab.tag}): a ${z.radius}-foot Emanation around it. ${ABILITY_NAMES[ab.abil] || ab.abil} save **DC ${ab.dc}**${dmg ? ` (${dmg}${ab.half ? ', half on a success' : ''})` : ''} when it moves onto a creature, one enters it or ends its turn there, once a turn; no save now.${ab.zone.slow ? ' Speed is halved in it.' : ''}`);
    if (ab.zone.slow) Object.entries(z.d).forEach(([id, d]) => { if (d <= z.radius && memberById(id)) heroSlow(e, ab, memberById(id).id, true); });
  }
  // A creature enters a foe's Emanation, or the Emanation moves onto it (its caster moved): its save now, once a turn; half Speed on
  // going in, off coming out. Run after each move on the map (js/map.js save) and after each save of the game (moves off the map).
  // shortcut: positions, not paths: a creature that walks through and out in one move is not caught, and off the map the save comes
  // after the rest of that click (a foe's attack after its move); upgrade if the map keeps paths.
  let zBusy = false;
  function zoneMoves() {
    if (zBusy || typeof S === 'undefined' || !Array.isArray(S.enemies)) return; zBusy = true;
    try {
      let any = false;
      S.enemies.forEach(e => {
        const z = e.conc && e.conc.zone; if (!z || !z.radius || !live(e)) return;
        const ab = zonePlan(e); if (!ab || !(ab.zone.enter || ab.zone.slow)) return;
        const was = z.d, now = z.d = zoneGaps(e, ab); if (!was) return;      // an older save: where they stand now is the start
        Object.entries(now).forEach(([id, d]) => {
          if (!(id in was) || (was[id] <= z.radius) === (d <= z.radius)) return;
          const m = memberById(id), x = m ? null : foe(id), into = d <= z.radius; any = true;
          if (m && ab.zone.slow) heroSlow(e, ab, m.id, into, [was[id], d]);
          if (!into || !ab.zone.enter || !S.combat.active || (ab.zone.once && !onceOk(z, id))) return;
          const rolled = ab.fail.eff.damage.map(dd => { const r = foeDice(dd.dice); return { total: r.total, text: r.text, type: dd.type }; });
          logMsg(`🌀 ${m ? memberName(m) : x.name} is now in ${e.name}'s **${ab.name}**.${rolled.length ? `\nDamage on a failure: ${rolled.map(r => `${r.text} ${r.type}`).join(' + ')} = **${rolled.reduce((n, r) => n + r.total, 0)}**${ab.half ? ' (half on a success)' : ''}` : ''}`);
          if (m) hit(e, ab, m, rolled); else hitFoe(e, ab, x, rolled);
        });
      });
      // a foe gone without its Concentration ending (removed from the fight): its half Speed goes too
      P.members.forEach(m => { const l = fxOf(m.id); if (!l.some(x => x.foeZone)) return; const keep = l.filter(x => { const f = x.foeZone && foe(x.source); return !x.foeZone || (f && live(f) && f.conc && f.conc.zone); }); if (keep.length !== l.length) { l.splice(0, l.length, ...keep); any = true; } });
      if (any) { if (window.FX) FX.flushAfter(); saveData(); render(); }
    } catch (x) { console.warn('Monsters.zoneMoves', x); } finally { zBusy = false; }
  }
  M.zoneMoves = zoneMoves;
  { let q = false; wrap('saveData', (o, a) => { if (!q) { q = true; setTimeout(() => { q = false; zoneMoves(); }, 0); } return o(...a); }); }
  if (window.BattleMap) (BattleMap.onSave = BattleMap.onSave || []).push(zoneMoves);
  M.leaveZone = (eid, mid) => { const e = foe(eid), z = e && e.conc && e.conc.zone; if (!z) return; z.inside = z.inside.filter(x => String(x) !== String(mid)); logMsg(`🚶 ${memberById(mid) ? memberName(memberById(mid)) : foe(mid) ? foe(mid).name : 'The hero'} is out of ${e.name}'s ${e.conc.spell}.`); saveData(); render(); };
  // A hero on screen casts a level 1+ spell: a foe that can cast Counterspell as its Reaction (the lich's Protective Magic, or
  // Counterspell in its Spellcasting list) within 60 feet tries it. The hero makes a Constitution save against its spell save DC.
  // Returns a line when the spell is countered (the slot is not spent; the action is: js/spellcast.js), else ''.
  M.counterHero = (spell, level) => {
    try {
      if (!S.combat.active || !(level >= 1)) return '';
      for (const e of S.enemies) {
        if (!live(e) || e.reacted || incapFoe(e) || (e.effects || []).some(x => x && x.mods && x.mods.silenced)) continue;
        const m = def(e); if (!m) continue;
        const rx = (m.reactions || []).find(r => /casts Counterspell/i.test(r.text || '')), c = castingOf(e), listed = c && c.other.find(x => /^Counterspell\b/i.test(x));
        if (!rx && !listed) continue;
        const key = rx ? rx.name : 'Counterspell', per = rx ? (rx.perDay || 0) : +((/\((\d+)\/Day\)/.exec(listed) || [])[1] || 0);
        const used = parseInt((e.rxUsed || {})[key]) || 0; if (per && used >= per) continue;
        if (distTo(e, P.activeId) > 60) continue;
        e.rxUsed = e.rxUsed || {}; e.rxUsed[key] = used + 1; e.reacted = true;
        const dc = c ? c.dc : 8 + ((m.pb) || 2);
        logMsg(`🚫✨ **${e.name}** casts **Counterspell** as its Reaction${rx ? ` (${rx.name})` : ''} against ${$('charName').value || 'your'}'s **${spell}**: a Constitution save, DC ${dc}.`);
        const sv = pcSave('con', dc, `${e.name}'s Counterspell`, e, true);
        if (sv.ok) { logMsg(`${spell} goes off all the same.`); return ''; }
        saveData(); render();
        return `**${spell} dissipates**: the action is wasted, but the spell slot is not spent.`;
      }
    } catch (x) { console.error('Monsters.counterHero', x); }
    return '';
  };
  M.useTrait = (e, ab, mids) => use(e, ab, mids, { trait: true });   // a reaction's save (Deflect Missile's redirect: js/montraits.js)
  M.use = (id, name, mids) => { const e = foe(id), ab = e && abilities(e).find(a => a.name === name); return ab ? use(e, ab, mids) : false; };

  // ------------------------------------------------------------------
  // WHAT AN ATTACK DOES ON A HIT (combat.js enemyAttack calls these)
  // ------------------------------------------------------------------
  const actionOf = (e, a) => { const m = def(e); return m && a ? [...(m.actions || []), ...(m.bonusActions || []), ...(m.legendaryActions || [])].find(x => x.name === a.name && x.toHit !== undefined) : null; };
  // The 2014 packs keep a run-up's effect in a trait, not in the attack ("Charge", "Pounce", "Dive Attack": "If it moves at least 20 ft
  // straight toward a target and then hits it with a gore attack on the same turn, the target takes an extra 7 (2d6) Piercing damage").
  // Given back in the words a hit text uses, for the attack it names ("a melee weapon attack": every melee one), so riderOf reads it.
  // shortcut: a dive is any 30 ft moved (a flyer moves on its Fly Speed, js/range.js), upgrade if foes get a height of their own
  const RUN_TRAIT = /(?:moves|dives) at least \d+ ft straight toward [^.]*?hits it with an? ([\w' ]+?) attack/i;
  const runTrait = (m, act) => {
    const tr = ((m && m.traits) || []).find(x => { const w = RUN_TRAIT.exec(x.text || ''); return w && (/^melee weapon$/i.test(w[1]) ? /^melee/.test(act.kind || '') : w[1].toLowerCase() === String(act.name).toLowerCase()); });
    return tr ? tr.text.replace(/\bdives at least/i, 'moves at least').replace(/the attack deals an extra (\d+ \([^)]*\)) damage to the target/i, 'the target takes an extra $1 damage')
      .replace(/must succeed on a DC ?(\d+)/i, 'makes a DC $1').replace(/\bbe knocked Prone/g, 'have the Prone condition').replace(/\bis knocked Prone/g, 'is Prone') : '';
  };
  M.autoHit = (e, a) => !!(actionOf(e, a) || {}).autoHit;      // "Melee Attack Roll: automatic hit" (a Marut's Unerring Slam): js/combat.js rolls no d20
  const riders = new Map();
  function riderOf(act, mon) {
    if (riders.has(act)) return riders.get(act);
    // ", or 2 (1d4) Bludgeoning damage if the goat moved 20+ feet straight toward the target": the other half of its damage (M.altOf), not a rider
    const base = /^[,\s]*or \d[^.]*\.?$/.test(act.onHit || '') && CHARGE.test(act.onHit) ? '' : act.onHit || '', tr = runTrait(mon, act), t = [base, tr].filter(Boolean).join(' '); let r = null;
    if (t) {
      const cl = clauses(t);
      r = { text: t, hom: /^Hit or Miss:/i.test(t), meleeOnly: /melee weapon attack/i.test(tr), notElf: /isn't an Undead or elf/i.test(t), humanoid: /is a Humanoid/i.test(cl.head), save: act.onHitSave || null,
        st: act.onHitSave && cl.Failure !== undefined ? stageOf(cl) : { eff: parseEffect(t.replace(/^[\s,;—]*(?:and\s+)?/, ''), { noDamage: true }), repeat: null, second: null } };
      // "Constitution Saving Throw: DC 12 ... Failure: 21 (6d6) Poison damage. Success: Half damage." (a Kamadan's Snakes): M.onHit rolls it
      const fd = act.onHitSave ? /^\d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) (\w+) damage\b/.exec(cl.Failure || '') : null;
      if (fd) { r.dmg = [{ dice: fd[1].replace(/\s/g, ''), type: fd[2].toLowerCase() }]; r.half = /^Half damage/i.test(cl.Success || ''); }
      const ch = new RegExp(CHARGE.source + '[^.]*?takes an (?:extra|additional) \\d+ \\((\\d+d\\d+(?: ?[+-] ?\\d+)?)\\)(?: (\\w+) damage)?', 'i').exec(t);
      if (ch) r.charge = { feet: +ch[1], dice: ch[2].replace(/\s/g, ''), type: (ch[3] || '').toLowerCase() };
      // "the rug can give it the Grappled condition (escape DC 13) instead of dealing damage": it does (M.skipDamage, M.noDamageWhy)
      r.instead = /\bGrappled condition\b[^.]*\binstead of dealing damage\b/i.test(t);
      // a sentence that is the run-up's extra damage and nothing more is rolled with the hit (M.skipDamage, M.chargeExtra): not a note
      if (ch) r.st.eff.notes = r.st.eff.notes.filter(n => !(CHARGE.test(n) && /takes an (?:extra|additional) \d+ \([^)]*\)(?: \w+)? damage\.?$/.test(n)));
      // The packs' short form has no onHitSave: "..., the target makes a DC 12 STR save or have the Prone condition." What stands before
      // the save happens on the hit (Grappled), the rest only on a failed save, and a run-up or "was Invisible" in the save's own
      // sentence gates the save. Two saves in one text (a choice of effects) stay a note, as before.
      const named = n => [...((mon && mon.actions) || []), ...((mon && mon.bonusActions) || [])].find(x => x.toHit !== undefined && x.name.toLowerCase() === n.toLowerCase());
      const svs = act.onHitSave ? null : t.match(/\bDC \d+ (?:STR|DEX|CON|INT|WIS|CHA) save or\b/g);
      if (svs && svs.length === 1) {
        const m = /^(.*?)(?:(?:the target|it) (?:also )?makes a )?DC (\d+) (STR|DEX|CON|INT|WIS|CHA) save or (.*)$/s.exec(t), own = sentences(m[1] + 'X').pop() || '';
        r.save = { abil: m[3].toLowerCase(), dc: +m[2] };
        // "...save or take 16 (3d10) Poison damage and has the Poisoned condition": rolled and dealt on a failed save (M.onHit). Not when
        // the save is another creature's or hangs on what the app can't tell (an evil target): that stays a note, as does damage that
        // comes later (swallowed). "Only once per turn" is kept by M.onHit too.
        const now = /\b(?:second|another|evil|good) creature\b/i.test(own) ? null : /^take (?:an (?:additional|extra) )?\d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) (\w+) damage(?: and \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) (\w+) damage)?(?:,? and )?/i.exec(m[4]);
        if (now) r.dmg = [[now[1], now[2]], [now[3], now[4]]].filter(x => x[0]).map(x => ({ dice: x[0].replace(/\s/g, ''), type: x[1].toLowerCase() }));
        r.once = /only once per turn/i.test(t);
        // "it can make one Bite attack against it as a Bonus Action", "two attacks—one with its bite and one with its snakes—against it as a Bonus Action"
        const ag = /can make (?:another|an?|one) ([A-Z][\w' ]*?) attack against it as a Bonus Action/i.exec(t) || /can make two attacks\W+one with its ([\w' ]+?) and one with its ([\w' ]+?)\W+against it as a Bonus Action/i.exec(t);
        if (ag) { r.again = ag.slice(1).filter(Boolean).map(n => (named(n) || (mon ? {} : { name: n })).name).filter(Boolean); if (!r.again.length) delete r.again; }
        const fail = (now ? m[4].slice(now[0].length).replace(/^[\s.]+/, '').replace(/[^.]*only once per turn\.?\s*/i, '') : m[4]).replace(r.again ? /[^.]*can make [^.]* as a Bonus Action\.?/i : /$^/, '');      // the Bonus Action attack is M.autoAfter's: not a note
        r.st = stageOf({ Failure: fail.replace(/^be pushed\b/, 'is pushed').replace(/^[a-z]/, c => c.toUpperCase()) });      // "...save or be pushed up to 10 ft away from it": the push is applyRiders'
        if (!r.st.eff.notes.every(n => (PUSH.test(n) || PUSH2.test(n)) && handled(n)) || r.st.eff.damage.length) r.st.eff.notes = [now ? `${t} (The save's damage is already dealt.)` : t];      // what the app doesn't do itself is shown whole, not as half a sentence
        const pe = parseEffect(m[1], { noDamage: true });
        if (pe.conds.length) r.pre = { eff: Object.assign(pe, { notes: [] }), repeat: null, second: null };
        const run = CHARGE.exec(own) || (tr && m[1].length >= base.length ? CHARGE.exec(tr) : null);      // a trait's save: the whole trait hangs on its run-up
        r.gate = run ? { charge: +run[1] } : /was Invisible before it attacked/i.test(own) ? { invis: true } : null;
      }
      // "...moved 30+ feet straight toward it immediately before the hit, the target has the Prone condition, and the allosaurus can make
      // one Bite attack against it." (the 2024 Allosaurus: no save, and no Bonus Action to pay): free, after the run-up in freeRun
      const fr = r.again || !mon ? null : /has the Prone condition, and [^.]*?can make (?:another|an?|one) ([A-Z][\w' ]*?) attack against it\./.exec(t), fa = fr && named(fr[1]), fc = fa && CHARGE.exec(t);
      if (fc) { r.again = [fa.name]; r.free = true; r.freeRun = +fc[1]; }
    }
    // "...and takes 10 (2d6 + 3) Bludgeoning damage at the start of each of its turns": the SRD lists those dice with the hit's own,
    // but they come later (heldTick, or a note), not with the hit: their places in the damage list (M.skipDamage)
    if (r) {
      const hit = (String(act.text || '').split('Hit:')[1] || '').split('Miss:')[0], at = [];
      sentences(hit).forEach(s => (s.match(/\d+ \(\d+d\d+(?: ?[+-] ?\d+)?\) [A-Z][a-z]+ damage/g) || []).forEach(() => at.push(/at the (?:start|end) of each\b/i.test(s))));
      if (at.length > 1 && !at[0] && at.some(x => x) && at.length === (act.damage || []).length)      // !at[0]: the first is the hit's own (a pack's "Hit: 3d6+6 Bludgeoning plus 2d6 Acid" has no such count)
        r.later = { at: at.map((x, i) => (x && i > 0 ? i : -1)).filter(i => i > 0), of: at.length };
    }
    riders.set(act, r); return r;
  }
  const riderFor = (e, a) => { const act = actionOf(e, a); return act ? riderOf(act, def(e)) : null; };
  M.riderOf = riderOf;      // an ally in that stat block (a Beast form, a sidekick, a summoned creature): js/wildshape.js
  const movedThisTurn = e => { const k = `${S.combat.round}:${S.combat.turn}`; return S.combat.active && e._mv && e._mv.key === k ? (e._mv.moved || 0) : 0; };
  // "takes an extra 1d6 if it moved 20+ feet straight toward the target": that part of the damage only counts after the run-up.
  // The same dice of another type (1d8 Necrotic beside the run-up's 1d8 Piercing) are not the run-up's.
  const chargeDice = (r, d) => String(d.dice).replace(/\s/g, '') === r.charge.dice && (!r.charge.type || !d.type || String(d.type).toLowerCase() === r.charge.type);
  const insteadOn = r => !!r && r.instead && !(window.FX && FX.immuneTo && FX.immuneTo('grappled'));      // a hero immune to Grappled takes the damage
  M.noDamageWhy = (e, a) => { try { return insteadOn(riderFor(e, a)) ? `${a.name} gives the Grappled condition instead of dealing damage` : ''; } catch (x) { return ''; } };
  M.skipDamage = (e, a, d) => {
    try { const r = riderFor(e, a); if (!r || !d) return false;
      if (insteadOn(r)) return true;
      if (r.later && (a.damage || []).length === r.later.of && r.later.at.includes(a.damage.indexOf(d))) return true;      // only while the list is the one the text reads as
      if (!r.charge || !chargeDice(r, d)) return false;
      const list = (a.damage || []).filter(x => chargeDice(r, x)); if (list.length > 1 && list[0] === d) return false;   // the same dice twice: the first is the hit itself
      if ((a.damage || []).indexOf(d) === 0) return false;
      return movedThisTurn(e) < r.charge.feet; } catch (x) { return false; }
  };
  // The packs' short form has the run-up's extra dice only in the hit text, not in the damage list: combat.js adds them after the run-up.
  // (and, from a 2014 trait, not in the attack's text at all; "with a melee weapon attack": not a thrown one)
  M.chargeExtra = (e, a, ranged) => {
    try { const r = riderFor(e, a), list = (a && a.damage) || []; if (!r || !r.charge || (ranged && r.meleeOnly)) return null;
      if (list.some((x, i) => i > 0 && chargeDice(r, x))) return null;      // listed: M.skipDamage gates it
      return movedThisTurn(e) >= r.charge.feet ? { dice: r.charge.dice, type: r.charge.type || (list[0] || {}).type || '' } : null; } catch (x) { return null; }
  };
  // "9 (2d6 + 2) Bludgeoning damage, or 11 (2d8 + 2) ... if <condition>": the other dice are rolled in place of the hit's own when the
  // condition holds, where the app can tell: a run-up (a Giant Seahorse's Ram, a Goat's), "the swarm is Bloodied" (its fewer dice), "had
  // Advantage on the attack roll" (a Chimera's Bite: ctx.adv), "the target is Bloodied" (a Blood Hawk), "the target is Grappled by the
  // mimic". { alt, plain: the dice they replace, base: a Goat's plain hit, which only its text has ("1 Bludgeoning damage, or 2 (1d4)"),
  // on, tag: for the log, when: for a label, moved, plus: "—plus 4 (1d8) Acid damage" still inside alt.if in a fight saved before the
  // stat block listed it apart }. Null: no such choice, or a condition the app can't check (the hit's own dice are rolled).
  // ctx.mid: the hero it goes for (the one on screen when not given). ctx.facts: an ally in that stat block (js/wildshape.js altOf) says
  // what holds itself: { moved, targetBloodied, holds, bloodied, text: the attack's line } (e is not read then).
  const ALT_PLUS = /—plus \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) (\w+) damage/;
  M.altOf = (e, a, ctx = {}) => {
    try {
      const list = (a && a.damage) || [], i = list.findIndex(d => d.alt && d.if), alt = list[i]; if (!alt) return null;
      const t = alt.if, run = CHARGE.exec(t), F = ctx.facts || (() => { const hero = P.members.find(x => String(x.id) === String(ctx.mid || P.activeId)), hh = hero ? memberHP(hero) : null;
        return { moved: run ? movedThisTurn(e) : 0, targetBloodied: !!hh && hh.max > 0 && hh.hp * 2 <= hh.max, holds: !!hero && needsMet(e, { needs: { by: ['grappled'] } }, hero), bloodied: e.hp * 2 <= e.maxHp, text: (actionOf(e, a) || {}).text }; })();
      const moved = run ? F.moved || 0 : 0;
      const c = run ? { on: moved >= +run[1], feet: +run[1], tag: `${moved} ft run-up`, when: `after a ${run[1]} ft run-up` }
        : /had Advantage on the attack roll/i.test(t) ? { on: !!ctx.adv, tag: 'Advantage', when: 'with Advantage' }
        : /^the target is Bloodied/i.test(t) ? { on: !!F.targetBloodied, tag: 'the target is Bloodied', when: 'against a Bloodied target' }
        : /^the target is Grappled by the /i.test(t) ? { on: !!F.holds, tag: 'it holds its target', when: 'against a creature it holds' }
        : /^the [\w ]+ is Bloodied/i.test(t) ? { on: !!F.bloodied, tag: 'it is Bloodied', when: 'when it is Bloodied' } : null;
      if (!c) return null;
      const plain = i > 0 && !list[i - 1].alt && !list[i - 1].if ? list[i - 1] : null, one = plain ? null : /Hit: (\d+) \w+ damage,? or/.exec(F.text || ''), px = ALT_PLUS.exec(t);
      return Object.assign(c, { alt, plain, base: one ? { dice: one[1], type: alt.type } : null, moved, plus: px ? { dice: px[1].replace(/\s/g, ''), type: px[2].toLowerCase() } : null });
    } catch (x) { return null; }
  };
  // for a label (the bar of a foe played by hand, js/battle.js): "1 bludgeoning (1d4 after a 20 ft run-up)"; '' when it has no such choice
  M.altLabel = (e, a) => { const r = M.altOf(e, a); return r ? `${r.base ? `${r.base.dice} ${r.base.type} ` : ''}(${r.alt.dice} ${r.when})${r.plus ? ` + ${r.plus.dice} ${r.plus.type}` : ''}` : ''; };
  M.onHit = (e, a, ctx = {}) => {
    try {
      if (a && a.spell && a.later) addLater(e, a.name, a.later, P.activeId);     // Acid Arrow: more at the end of the target's next turn
      if (a && a.lunge && a.lunge.prone && !ctx.miss && (parseInt($('charHP').value) || 0) > 0 && applyConds(e, a.lunge.name, null, LUNGE_PRONE).length) render();
      const r = riderFor(e, a); if (!r || (ctx.miss && !r.hom)) return;
      // "it can grapple only one creature at a time": a hit on someone else while it holds a hero grabs nobody new
      const full = heldFull(e, a); if (full && !full.none && !full.held.some(m => m.id === P.activeId)) { logMsg(`🤼 ${e.name} already holds ${full.held.map(m => memberName(m)).join(' and ')} with its ${a.name}: one at a time, so nobody new is Grappled.`); return; }
      if ((parseInt($('charHP').value) || 0) <= 0) { if (!r.save) applyRiders(e, r.st.eff.notes, ctx.hurt); return; }   // a drain still lowers the maximum of a hero it dropped
      const who = $('charName').value || 'You';
      if (r.notElf && /\belf\b/i.test($('charRace').value || '')) { logMsg(`🧝 ${who} ${verbFor(who, 'is')} an elf: ${e.name}'s ${a.name} has no further effect.`); return; }
      const c = { adv: !!ctx.adv, moved: movedThisTurn(e), hp: parseInt($('charHP').value) || 0 };
      let sv = null;
      if (r.pre && applyConds(e, a.name, null, r.pre, c).length && window.Battle) render();
      if (r.gate && !(r.gate.charge ? c.moved >= r.gate.charge : isOn((e.conditions || {}).invisible))) return;   // no run-up (or it wasn't Invisible): no save, nothing more
      if (r.save) {
        if (r.once) { const k = `${S.combat.round}:${S.combat.turn}:${a.name}`; if (S.combat.active && e._once === k) return; e._once = k; }      // "only once per turn"
        sv = pcSave(r.save.abil, r.save.dc, `${e.name}'s ${a.name}`, null, false, r.st.eff.conds.map(c => c.name));
        if (sv.ok && !r.half) return;
        if (r.dmg) {
          // one lot of damage, whatever its types (as hurtMember, which takes one type); half of it on a made save when the text says so
          const cut = sv.ok ? 2 : 1, rolled = r.dmg.map(d => { const x = foeDice(d.dice); return { amount: Math.floor(x.total / cut), text: x.text, type: d.type }; }), sum = rolled.reduce((n, x) => n + x.amount, 0);
          const inc = window.FX ? FX.incoming(rolled.map(x => ({ amount: x.amount, type: x.type })), { attack: false, source: e }) : null, take = inc ? inc.total : sum;
          logMsg(`${sv.ok ? 'Made save, half' : 'Failed save'}: ${rolled.map(x => `${x.text} ${x.type}`).join(' + ')} = **${sum}**` + (inc && (inc.notes.length || take !== sum) ? `\n*${inc.notes.join('; ') || 'features'}: ${who} ${verbFor(who, 'takes')} **${take}***` : ''));
          if (take > 0) damagePlayer(take, `${e.name}'s ${a.name}`);
        }
        if (sv.ok) return;
      }
      applyRiders(e, r.st.eff.notes, ctx.hurt);
      const got = applyConds(e, a.name, r.save, r.save ? failed(r.st, sv, r.save.dc) : r.st, c);
      // "If the target has the Prone condition, it can make another Claws attack against it as a Bonus Action" (M.autoAfter makes it)
      if (r.again && got.includes('prone') && ownTurn(e) && !slowed(e) && (r.free || !turnMark(e).bonus)) { e._again = { key: `${S.combat.round}:${S.combat.turn}`, names: r.again.slice(), mid: P.activeId, ...(r.free ? { free: true } : {}) }; if (!P.autoMonsters) logMsg(`🐾 ${e.name} can make ${r.again.length > 1 ? `a ${r.again.join(' and a ')}` : `one more ${r.again[0]}`} attack against ${$('charName').value || 'you'}${r.free ? ' (it costs no action)' : ' as a Bonus Action'}.`); }
      noteLine(e, a.name, r.st.eff.notes.filter(n => !/^If the target is a (?:creature|Humanoid)[^.]*subjected to the following effect\.?$/i.test(n)));
      if (window.Battle) render();
    } catch (x) { console.error('Monsters.onHit', x); }
  };
  // "Hit or Miss: ... the target makes a DC 22 CON save or ...": the same on a miss (combat.js enemyAttack)
  M.onMiss = (e, a) => M.onHit(e, a, { miss: true });

  // "the cloaker halves the damage it takes (round down), and the target takes the same amount of damage": damage dealt to a foe
  // attached to a hero (js/combat.js damageEnemy). Returns what the foe takes; the hero takes the same, of the damage's own type(s) (byType:
  // 'fire' or { slashing: 6, fire: 4 }, the parts split in proportion), so their Resistances count. Untyped when it came without a type.
  M.attachShare = (e, amount, byType) => {
    try {
      const m = amount > 0 && live(e) && P.members.find(x => { const c = attOf(condsOf(x), e.id); return !memberDead(x) && c && c.mon && c.mon.share; });
      if (!m) return amount;
      const half = Math.floor(amount / 2);
      logMsg(`🦇 ${e.name} is attached to ${memberName(m)}: of ${amount} damage it takes **${half}**, and ${memberName(m)} takes **${half}**.`);
      if (half) asMember(m.id, () => {
        const raw = typeof byType === 'string' ? { [byType]: 1 } : byType || {}, ks = Object.keys(raw).filter(k => k && k !== 'untyped' && raw[k] > 0), sum = ks.reduce((n, k) => n + raw[k], 0);
        const parts = ks.map(k => ({ type: String(k).toLowerCase(), amount: Math.floor(half * raw[k] / sum), f: (half * raw[k] / sum) % 1 }));
        let left = half - parts.reduce((n, x) => n + x.amount, 0); parts.slice().sort((a, b) => b.f - a.f).forEach(x => { if (left > 0) { x.amount++; left--; } });
        const inc = parts.length && window.FX ? FX.incoming(parts.map(x => ({ amount: x.amount, type: x.type })), { attack: false, source: e }) : null, take = inc ? inc.total : half;
        if (inc && (inc.notes.length || take !== half)) logMsg(`*${inc.notes.join('; ') || 'features'}: ${memberName(m)} takes **${take}***`);
        if (take > 0) damagePlayer(take, `${e.name} (attached)`);
        if (inc && window.FX) FX.flushAfter();
      });
      return half;
    } catch (x) { console.error('Monsters.attachShare', x); return amount; }
  };

  // ------------------------------------------------------------------
  // THE HERO'S WAY OUT OF A GRAPPLE, AND WAKING A SLEEPING ALLY (actions on the Battle bar)
  // ------------------------------------------------------------------
  M.pcActions = () => {
    const g = S.conditions.grappled; const out = [];
    if (g && typeof g === 'object' && g.mon && g.mon.escapeDC) out.push({ id: 'escape', cost: 'action', icon: '🤼', name: 'Escape grapple', sub: `DC ${g.mon.escapeDC}`,
      text: `Action: a Strength (Athletics) or Dexterity (Acrobatics) check against DC ${g.mon.escapeDC} ends the grapple by ${g.mon.srcName || 'the monster'} (the better of the two is rolled).` });
    P.members.forEach(m => detachables(m).forEach((x, i) => { const mon = x.mon, me = m.id === P.activeId;
      out.push({ id: `${me ? 'detach' : `detach:${m.id}`}${i ? `@${x.source}` : ''}`, cost: 'action', icon: '🦇', name: me ? `Detach ${mon.srcName}` : `Detach ${mon.srcName} from ${memberName(m)}`, sub: mon.detachDC ? `DC ${mon.detachDC}` : 'no check', why: me ? null : wakeWhy(m),
        text: `Action: ${mon.detachDC ? `a Strength${mon.detachStr ? '' : ' (Athletics)'} check against DC ${mon.detachDC} pulls` : 'pull'} ${mon.srcName} off ${me ? 'you' : memberName(m)}.${me ? '' : ` You have to be within 5 feet${S.combat.active && !onGrid(m) ? ': without the grid map the app asks if you are' : ''}.`}` }); }));
    sleepers().forEach(m => out.push({ id: `wake:${m.id}`, cost: 'action', icon: '👋', name: `Wake ${memberName(m)}`, sub: '5 ft', why: wakeWhy(m),
      text: `Action: shake ${memberName(m)} awake. The sleep ends on them. You have to be within 5 feet${S.combat.active && !onGrid(m) ? ': without the grid map the app asks if you are' : ''}.` }));
    return out;
  };
  // Sleep (2024): "the spell ends on a target if ... someone within 5 feet of it takes an action to shake it out of the spell's
  // effect"; Sleep Breath says the same. Off the grid map the app knows no distance between two heroes: in a fight a Player character is
  // asked (a "no" costs nothing and greys the button until they move), and an Auto companion counts the sleeper as 30 ft away.
  // A Cloaker's Attach: "The target or a creature within 5 feet of it can take an action to try to detach the cloaker, doing so by
  // succeeding on a DC 14 Strength (Athletics) check" (the 5 feet as for waking a sleeper, wakeWhy).
  // A Stirge's "can detach the stirge as an action" needs no check (detachFree); a Darkmantle's "detach the darkmantle from itself": only
  // the hero it is on (detachSelf).
  // Each attached creature has its own Detach ('detach' / 'detach:<hero>' for a hero's first, '...@<monster>' for the others).
  const detachables = m => { const l = attList(condsOf(m)); return !l.length || memberDead(m) ? [] : l.filter(x => x.mon && (x.mon.detachDC || x.mon.detachFree) && (!x.mon.detachSelf || m.id === P.activeId)); };
  const attachedHeroes = () => P.members.filter(m => detachables(m).length);
  const sleepers = () => P.members.filter(m => m.id !== P.activeId && asleep(m, mon => mon.wake !== 'damage'));
  const onGrid = m => !!(window.BattleMap && BattleMap.active() && BattleMap.placed(P.activeId) && BattleMap.placed(m.id));
  const wakeWhy = m => {
    if (!onGrid(m)) { const t = Battle.turn(); return S.combat.active && t.wakeFar && t.wakeFar[m.id] === t.move ? `you said ${memberName(m)} is more than 5 ft away: move closer first` : null; }
    const d = BattleMap.between(P.activeId, m.id); if (d > 5) return `${memberName(m)} is ${d} ft away: move within 5 ft first`;
    return window.Terrain && Terrain.mapCover(P.activeId, m.id) === 'total' ? `a wall is between you and ${memberName(m)}` : null;
  };
  // An Auto companion (js/features-ui.js autoTurn) spends its action on a sleeper it can get to. True when the turn went on it.
  M.autoWake = r => autoReach(r, sleepers(), m => `wake:${m.id}`);
  // ...or on pulling an attached creature off: itself first, then an ally it can get to. It always tries (the creature drains, blinds or
  // splits damage every turn); a check it fails still spends the action.
  M.autoDetach = r => {
    const t = Battle.turn(); if (!S.combat.active || r.blocked.action || (t.action && !t.extraActions)) return false;
    const all = attachedHeroes(), me = all.find(m => m.id === P.activeId), name = $('charName').value || 'Ally', say = m => logMsg(`🤖 ${name} ${verbFor(name, 'tries')} to pull ${detachables(m)[0].mon.srcName} off${m === me ? '' : ` ${memberName(m)}`}.`);
    if (me) { Battle.spend('action'); say(me); return M.pcAct('detach', true); }
    return autoReach(r, all, m => `detach:${m.id}`, say);
  };
  // ...walking up to that ally first (off the grid map the ally counts as 30 ft away). say: a line before the action.
  function autoReach(r, list, idOf, say) {
    const t = Battle.turn(); if (!S.combat.active || r.blocked.action || (t.action && !t.extraActions)) return false;
    const need = m => (!onGrid(m) ? Range.START - 5 : wakeWhy(m) ? Terrain.need(P.activeId, m.id, 5) : 0), left = r.blocked.move ? 0 : Battle.moveLeft();
    const m = list.filter(x => need(x) <= left).sort((a, b) => need(a) - need(b))[0]; if (!m) return false;
    if (!onGrid(m)) { t.move += need(m); logMsg(`👣 ${$('charName').value || 'Ally'} moves ${need(m)} ft to reach ${memberName(m)} (no map: counted as ${Range.START} ft away).`); }
    else if (wakeWhy(m)) {
      const n = BattleMap.approach(P.activeId, m.id, left, 5); t.move += n; if (n) logMsg(`👣 ${$('charName').value || 'Ally'} moves ${n} ft toward ${memberName(m)}.`);
      if (!memberUp(memberById(P.activeId))) return true;      // cut down by an Opportunity Attack on the way
      if (wakeWhy(m)) return false;
    }
    Battle.spend('action'); if (say) say(m); return M.pcAct(idOf(m), true);
  }
  M.pcAct = (id, near) => {
    const z = sleepers().find(m => id === `wake:${m.id}`);
    if (z) {
      if (!near && wakeWhy(z)) return false;
      if (!near && S.combat.active && !onGrid(z) && !confirm(`Is ${$('charName').value || 'this character'} within 5 feet of ${memberName(z)}? Without the grid map the app can't tell.\n\nOK: yes, use the action to wake them. Cancel: no, nothing is spent.`)) { const t = Battle.turn(); (t.wakeFar = t.wakeFar || {})[z.id] = t.move; logMsg(`🚫 ${memberName(z)} is more than 5 ft away: move closer first.`); return false; }
      logMsg(`👋 **${$('charName').value || 'You'}** use${$('charName').value ? 's' : ''} an action to shake **${memberName(z)}** awake.`); return wakeHero(z.id, 'shaken awake');
    }
    const d = /^detach(?::([^@]+))?(?:@(.+))?$/.exec(id), dm = d && attachedHeroes().find(m => String(m.id) === String(d[1] || P.activeId));
    const dx = dm && (d[2] ? detachables(dm).find(x => String(x.source) === d[2]) : detachables(dm)[0]);
    if (dx) {
      const mon = dx.mon, me = dm.id === P.activeId, who = $('charName').value || 'You';
      if (!me && !near && wakeWhy(dm)) return false;
      if (!me && !near && S.combat.active && !onGrid(dm) && !confirm(`Is ${$('charName').value || 'this character'} within 5 feet of ${memberName(dm)}? Without the grid map the app can't tell.\n\nOK: yes, use the action to pull ${mon.srcName} off. Cancel: no, nothing is spent.`)) { const t = Battle.turn(); (t.wakeFar = t.wakeFar || {})[dm.id] = t.move; logMsg(`🚫 ${memberName(dm)} is more than 5 ft away: move closer first.`); return false; }
      const total = !mon.detachDC ? null : mon.detachStr ? quickRoll('str', false, null, mon.detachDC) : quickRoll(SKILLS.athletics, false, 'athletics');
      if (total !== null && total < mon.detachDC) { logMsg(`🦇 **${total}** vs DC ${mon.detachDC}: ${mon.srcName} stays attached to ${me ? who : memberName(dm)}.`); return true; }
      logMsg(`🦇 ${total === null ? '' : `**${total}** vs DC ${mon.detachDC}: `}${who} ${verbFor(who, 'pulls')} ${mon.srcName} off${me ? '' : ` ${memberName(dm)}`}.`);
      unattach(dm, dx.source, `${who} pulled ${mon.srcName} off`); sweep(); if (G('renderConditions')) renderConditions(); if (G('renderPlay')) renderPlay(); saveData();
      return true;
    }
    if (id !== 'escape') return false;
    const g = S.conditions.grappled; if (!g || !g.mon || !g.mon.escapeDC) return false;
    const key = skillTotal('athletics').total >= skillTotal('acrobatics').total ? 'athletics' : 'acrobatics';
    const total = quickRoll(SKILLS[key], false, key);
    if (total >= g.mon.escapeDC) { logMsg(`🤼 **${total}** vs DC ${g.mon.escapeDC}: ${$('charName').value || 'You'} break${$('charName').value ? 's' : ''} free of ${g.mon.srcName || 'the grapple'}.`); setCondition('grappled', false); }
    else logMsg(`🤼 **${total}** vs DC ${g.mon.escapeDC}: still Grappled by ${g.mon.srcName || 'the monster'}.`);
    return true;
  };

  // ------------------------------------------------------------------
  // AUTO MONSTERS: which ability it uses, and on whom
  // ------------------------------------------------------------------
  // What its Multiattack says about its save abilities: used on top of the attacks, instead of one of them, or instead of all of them.
  function multiRef(e) {
    const m = def(e); const ma = m && (m.actions || []).find(a => /^multiattack$/i.test(a.name)); const out = {};
    if (!ma) return out; const t = ma.text || '';
    abilities(e).forEach(ab => {
      if (!t.includes(ab.name)) return; const n = reEsc(ab.name);
      const rep = new RegExp(`replace (one|two|three|four|any|the [\\w ]+?) attacks?[^.]*${n}`, 'i').exec(t);
      // "uses Eye Ray twice", "three times", "thrice"
      const x = new RegExp(`${n}\\s+(twice|thrice|(one|two|three|four|five|six) times)\\b`, 'i').exec(t), times = !x ? 1 : /^twice$/i.test(x[1]) ? 2 : /^thrice$/i.test(x[1]) ? 3 : NUMS[x[2].toLowerCase()];
      if (rep) out[ab.name] = { mode: 'replace', n: NUMS[rep[1].toLowerCase()] || 1 };
      else if (new RegExp(`attacks? or uses[^.]*${n}`, 'i').test(t)) out[ab.name] = { mode: 'instead', times };
      else { const cl = (new RegExp(`\\buses?\\b[^.]*${n}[^.]*`, 'i').exec(t) || [''])[0]; out[ab.name] = { mode: 'add', times, either: /\bor\b|\beither\b/i.test(cl) }; }
    });
    return out;
  }
  // What its usual attacks deal in a turn on average, to weigh a spell against (Multiattack: "makes three Rend attacks").
  // With a hero m: what they should deal to that hero this turn (chance to hit counted, nothing for an attack it can't get in reach).
  const NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  // With the foe e: its other dice when their condition holds now (M.altOf), and the plain damage only the text has (a Goat's Ram: 1).
  const atkAvg = (a, e) => {
    const av = d => (window.SRDEngine && SRDEngine.dice ? SRDEngine.dice.average(d.dice) : 0), ra = e ? M.altOf(e, a) : null;
    return (a.damage || []).filter(d => !d.alt && !d.if).reduce((s, d) => s + av(d), 0) + (!ra ? 0 : ra.on ? av(ra.alt) - (ra.plain ? av(ra.plain) : 0) : ra.base ? av(ra.base) : 0);
  };
  M.attackAvg = atkAvg;      // solo/dm.js
  function routineAvg(e, m0) {
    const avg = a => atkAvg(a, e);
    const best = Math.max(0, ...(e.attacks || []).map(a => avg(a) * (!m0 ? 1 : canGet(e, a, m0) ? Battle.enemyOdds(e, a, m0).chance : 0))); if (!best) return 0;
    const m = def(e), ma = m && (m.actions || []).find(a => /^multiattack$/i.test(a.name)); let n = 0;
    if (ma) for (const x of String(ma.text || '').split(/,?\s+or\s+(?=it\s)/i)[0].matchAll(/\b(one|two|three|four|five|six)\s+(?:[A-Z][\w' -]*?\s+)?attacks?\b/g)) n += NUMS[x[1].toLowerCase()];
    return best * Math.max(1, n);
  }
  // Attack a reaches hero m now, or after a walk its Speed covers (as enemyAttack does it in js/range.js).
  function canGet(e, a, m) {
    if (Range.foeInRange(e, a, m.id)) return true;
    const f = Range.foeReach(a), to = Math.max(5, f.ranged ? f.normal : f.reach);
    const need = BattleMap.active() && BattleMap.feet(e, m.id) !== null ? Terrain.need(e, m.id, to) : distTo(e, m.id) - to;
    return need <= Range.foeSpeed(e) - movedThisTurn(e);
  }
  // What a damage spell should deal to the heroes t it would go at (pick): the chance to hit or to fail the save counted.
  function spellWorth(e, ab, t) {
    if (ab.spellKind === 'darts') return ab.avg / ab.rays * t.filter(m => !shieldUp(m)).length;
    if (ab.spellKind === 'attack') return t.length ? ab.avg * Battle.enemyOdds(e, { toHit: ab.toHit, kind: 'ranged', range: [ab.range, ab.range] }, t[0]).chance : 0;
    if (!ab.fail.eff.damage.length) return controlWorth(e, ab, t);
    return t.reduce((n, m) => { const fail = failChance(ab, m); return n + ab.avg * (ab.rider ? 1 : fail + (ab.half ? (1 - fail) / 2 : 0)); }, 0);
  }
  const failChance = (ab, m) => {
    const d = memberData(m), bonus = Math.floor(((parseInt((d.stats || {})[ab.abil]) || 10) - 10) / 2) + ((d.saves || {})[ab.abil] ? pbFor(d.level) : 0);
    return Math.min(1, Math.max(0, (ab.dc - 1 - bonus) / 20));
  };
  // A spell that only puts a condition on (Hold Monster, Fear), in the same measure: each hero likely to fail is worth 1.25 rounds of
  // its attacks (all hitting) when the condition takes their turns, a quarter round otherwise. Nothing for a hero who can't act
  // anyway, has the condition already or is immune to it.
  function controlWorth(e, ab, t) {
    const names = ab.fail.eff.conds.map(c => c.name), full = routineAvg(e) * (names.some(k => INCAP.includes(k)) ? 1.25 : 0.25);
    return t.reduce((n, m) => {
      const c = condsOf(m); if (INCAP.some(k => isOn(c[k]))) return n;
      return asMember(m.id, () => !!sleepProof(ab) || names.every(k => isOn(c[k]) || (window.FX && FX.immuneTo(k)))) ? n : n + full * failChance(ab, m);
    }, 0);
  }
  // Magic Missile: the hero each dart goes at. Enough darts (on average) to drop a hero who is low, the rest at the hero it picked.
  // While there is someone else, none at a hero whose Shield is up (no damage) or who is asleep (it would wake them).
  function aimDarts(ab, ok, prefId) {
    const good = ok.filter(m => !shieldUp(m) && !asleep(m)), list = good.length ? good : ok; if (!list.length) return [];
    const need = m => Math.ceil((hpOf(m) + (parseInt(memberData(m).tempHp) || 0)) / (ab.avg / ab.rays)), out = [];
    list.slice().sort((a, b) => need(a) - need(b)).forEach(m => { if (need(m) <= ab.rays - out.length) out.push(...Array(need(m)).fill(m)); });
    const others = list.filter(m => !out.includes(m)), from = others.length ? others : list, rest = from.find(m => m.id === prefId) || from[0];
    while (out.length < ab.rays) out.push(rest);
    return out;
  }
  // ------------------------------------------------------------------
  // ACTION ECONOMY on its own turn: one Attack action, as many attacks as its Multiattack makes (1 without one).
  // Every path that rolls its attacks goes through enemyAttack (combat.js), which asks attackWhy and counts the attack.
  // Legendary Actions, Opportunity Attacks and other reactions come on other creatures' turns and are not counted.
  // ------------------------------------------------------------------
  function attacksPerAction(e) {
    const m = def(e), ma = m && (m.actions || []).find(a => /^multiattack$/i.test(a.name)); if (!ma) return 1;
    const t = String(ma.text || ma.desc || '');
    if (/as many [\w' -]*attacks as/i.test(t)) return 5;   // shortcut: a Hydra's heads aren't tracked, so its starting five; count heads if they ever are
    let best = 0;     // its largest option ("two Claw attacks, or it makes three Arrow attacks"); "replace one attack" is not one more
    for (const opt of t.split(/,?\s+or\s+(?=it\s)/i)) { let n = 0; for (const x of opt.matchAll(/(?<!replace )\b(one|two|three|four|five|six)\s+(?:[A-Za-z][\w' -]*?\s+)?attacks?\b/gi)) n += NUMS[x[1].toLowerCase()]; best = Math.max(best, n); }
    return Math.max(1, best);
  }
  const ownTurn = e => !!e && S.combat.active && String(curId()) === String(e.id) && !(window.Reactions && Reactions.inOA);   // a Riposte on its turn is its Reaction
  const atkMark = e => { const k = `${S.combat.round}:${S.combat.turn}`; if (!e._atk || e._atk.key !== k) e._atk = { key: k, used: 0 }; return e._atk; };
  // What an ability used as its action costs out of the Attack action: a Multiattack "replace one attack" ability its n attacks,
  // one it "uses ... instead" its share, one Multiattack adds nothing, any other the whole action.
  function actionCost(e, ab) {
    if (!ab || ab.slot === 'bonus') return 0;
    const md = multiRef(e)[ab.name] || {}, n = attacksPerAction(e);
    return md.mode === 'add' ? 0 : md.mode === 'replace' ? md.n : md.mode === 'instead' ? n / (md.times || 1) : n;
  }
  const spentWhy = (e, n) => { const t = atkMark(e); return t.why || (n > 1 ? `it has made its ${n} attacks this turn (Multiattack)` : 'it has already attacked this turn'); };
  // Why it can't make this attack now (null: it can). A spell's rays (a = the spell) were paid for when it was cast.
  // an attack roll with Recharge X-6 or N/Day (an Ape's Rock, a Chain Smash): spent like an ability until it recharges
  const limitOf = (e, a) => { const act = a && !a.spell && actionOf(e, a); return act && (act.recharge || act.perDay) ? { name: a.name, recharge: act.recharge || 0, perDay: act.perDay || 0 } : null; };
  M.attackReady = (e, a) => { const u = limitOf(e, a); return !u || stateOf(e, u).ready; };
  // A hold that comes with an attack is kept to one target, as the stat block says:
  //   "Until this grapple ends, ... the snake can't constrict another target", "it can constrict only one creature at a time",
  //   "can't use its Bite attack or Tongue attack on another target": while it holds a living hero, that attack is for that hero only;
  //   "can't use this tentacle on another target. It has four tentacles": the same, once every tentacle holds someone;
  //   "it can grapple only one creature at a time (with its harpoon)": the attack is still made, but a hit grabs nobody new (M.onHit);
  //   "While grappling the target, the rug can't take this action": not against anyone, the held hero included.
  // Who it holds is read from the heroes' Grappled condition (its source and the attack that set it), so nothing new is saved.
  //   "the cloaker can't make Attach attacks against other targets": the same, read from the Attached state.
  const NO_OTHER = /can(?:'t|not) (?!grapple another)[\w' ]*?another (?:target|creature)|can (?!grapple)\w+ only one (?:target|creature) at a time|can(?:'t|not) make [\w' ]*?attacks? against other targets/i;
  const NOT_WHILE = /While grappling (?:the target|a creature), (?:the [\w -]+?|it) can't (?:take this action|make an? ([\w' ]+?) attack)\b/i;
  const ONE_GRAB = /can grapple (?:only )?one (?:target|creature) at a time|can(?:'t|not) grapple another (?:target|creature)/i;
  // the same for an attach: "While attached, the stirge can't make Proboscis attacks", "While attached, it can't attack" (a sorrowsworn:
  // none of its attacks), "While attached to a target, the darkmantle can attack only the target" (every attack, for that hero only)
  const ATT_NONE = /While (?:(?:the [\w -]+?|it) is )?attached(?: to (?:it|the target|a target))?, (?:the [\w -]+?|it) can't (?:make (?:an? )?([\w' ]+?) attacks?|attack)\b/i;
  const ATT_ONLY = /While (?:(?:the [\w -]+?|it) is )?attached(?: to (?:it|the target|a target))?, (?:the [\w -]+?|it) can attack only the target\b/i;
  const holds = new Map();      // stat block attack -> { by: the attacks whose hold binds it, cap, grabOnly } or null (read once)
  function holdRule(m, act) {
    if (holds.has(act)) return holds.get(act);
    const txt = x => `${x.text || ''} ${x.onHit || ''}`, atks = [...(m.actions || []), ...(m.bonusActions || []), ...(m.legendaryActions || [])].filter(x => x.toHit !== undefined && !/•/.test(txt(x)));
    const nw = NOT_WHILE.exec(txt(act)), none = !!nw && (!nw[1] || nw[1].toLowerCase() === act.name.toLowerCase());
    const own = atks.includes(act) && (none || NO_OTHER.test(txt(act)) || ONE_GRAB.test(txt(act)));
    // another attack's hold that names this one ("...can't use its Bite attack or Tongue attack on another target", on the Bite)
    const by = atks.filter(x => (x === act && own) || (x !== act && NO_OTHER.test(txt(x)) && new RegExp(`\\b${reEsc(act.name)} attack\\b[^.]*another (?:target|creature)`, 'i').test(txt(x)))).map(x => x.name);
    const n = /(?:this|the same) tentacle/i.test(txt(act)) && /\bhas (\w+) tentacles\b/i.exec(txt(act));
    let r = by.length ? { by, cap: n ? (Object.assign({ ten: 10, eight: 8 }, NUMS)[n[1].toLowerCase()] || 1) : 1, none, grabOnly: own && !none && !NO_OTHER.test(txt(act)) } : null;
    const at = !r && atks.includes(act) && atks.find(x => ATTACH.test(txt(x)) && (ATT_NONE.test(txt(x)) || ATT_ONLY.test(txt(x)))), an = at && ATT_NONE.exec(txt(at));
    if (at && (!an || !an[1] || an[1].toLowerCase() === act.name.toLowerCase())) r = { by: [at.name], cap: 1, none: !!an, grabOnly: false };
    holds.set(act, r); return r;
  }
  // The living heroes this attack holds now, when it can hold no more: null while it is free to take anyone.
  function heldFull(e, a) {
    const act = a && !a.spell && actionOf(e, a), rule = act ? holdRule(def(e), act) : null; if (!rule) return null;
    const held = P.members.filter(m => !memberDead(m) && [condsOf(m).grappled, attOf(condsOf(m), e.id)].some(g => isOn(g) && typeof g === 'object' && String(g.source) === String(e.id) && g.mon && rule.by.includes(g.mon.by)));
    return held.length >= rule.cap ? { held, grabOnly: rule.grabOnly, none: rule.none } : null;
  }
  const holdWhy = (e, a, tid) => {
    const h = heldFull(e, a), who = h && h.held.map(m => memberName(m)).join(' and ');
    const att = h && h.held.some(m => attOf(condsOf(m), e.id));
    if (h && h.none) return `${a.name}: it can't use it while it ${att ? 'is attached to' : 'holds'} ${who}`;
    return h && !h.grabOnly && tid !== undefined && tid !== null && !h.held.some(m => String(m.id) === String(tid)) ? (att ? `${a.name}: it is attached to ${who} and can't use it on another target until it detaches` : `${a.name}: it holds ${who} with it and can't use it on another target until that grapple ends`) : null;
  };
  M.holdRule = (m, act) => holdRule(m, act);
  M.holdWhy = (e, a, tid) => { try { return a ? holdWhy(e, a, tid) : null; } catch (x) { return null; } };      // per hero: js/battle.js greys the ones it can't go for
  // a pounce that knocked its target Prone this turn (M.onHit): one more of that attack, as its Bonus Action (g.free: at no cost, the 2024 Allosaurus)
  const againNames = g => (g ? g.names || [g.name] : []);      // g.name: a fight saved before a pounce could open two attacks
  const againOk = (e, a) => { const g = e._again; return !!g && !!a && g.key === `${S.combat.round}:${S.combat.turn}` && againNames(g).includes(a.name) && ownTurn(e) && !slowed(e) && (g.began || g.free || !turnMark(e).bonus) && atkMark(e).used + 1 > attacksPerAction(e) + 1e-9; };
  M.attackWhy = (e, a, tid) => { const u = limitOf(e, a), st = u && stateOf(e, u); if (st && !st.ready) return `${a.name}: ${st.why}`;
    const hw = a ? holdWhy(e, a, tid) : null; if (hw) return hw;      // tid: the hero it would attack (js/combat.js enemyAttack)
    if (!ownTurn(e) || (a && (a.spell || a.lunge)) || againOk(e, a)) return null; const n = attacksPerAction(e); return atkMark(e).used + 1 > n + 1e-9 ? spentWhy(e, n) : slowed(e) && atkMark(e).made ? 'slowed (Slow): one attack a turn' : slowWhy(e, 'action'); };
  M.spendAttack = (e, a) => { const u = limitOf(e, a); if (u) spendUse(e, u); if (a && a.lunge) return; if (againOk(e, a)) { const g = e._again, left = againNames(g).slice(); left.splice(left.indexOf(a.name), 1); if (!g.free) turnMark(e).bonus = true; if (left.length) { g.names = left; g.began = true; } else delete e._again; return; } if (ownTurn(e) && !(a && a.spell)) { const t = atkMark(e); t.used++; t.made = (t.made || 0) + 1; } };
  // Slow (the spell, js/spellrules.js): "an action or a Bonus Action, not both" and one attack on its own turn, for a foe played by hand
  // as for Auto (M.routine, autoLunge and M.autoBefore keep to it too). made: the attacks it has rolled this turn (M.spendAttack).
  const slowed = e => (e.spellHolds || []).some(h => h.slowed);
  // Slow (SRD 5.2.1): "If an affected creature casts a spell with a Somatic component, there is a 25 percent chance the spell
  // fails". True when it failed (logged): the action and the use (N/Day) are spent all the same.
  function slowFails(e, ab) {
    if (!ab || !ab.spell || !ab.somatic || !slowed(e)) return false;
    const r = die(100), no = r <= 25;
    logMsg(no ? `🐌 **${e.name}** is slowed: its gestures for **${ab.name}** are too slow (d100 = ${r}, 25 or lower). **The spell fails.**` : `🐌 ${e.name} is slowed: d100 = ${r}, its gestures for ${ab.name} are quick enough (a 25 or lower fails).`);
    return no;
  }
  const slowWhy = (e, slot) => {
    if (!slowed(e) || !ownTurn(e)) return null;
    const tm = turnMark(e), k = `${S.combat.round}:${S.combat.turn}`, acted = tm.action || atkMark(e).used > 0 || !!(e._mv && e._mv.key === k && e._mv.dashed);
    return slot === 'bonus' ? (acted ? 'slowed (Slow): it has taken its action this turn, so it has no Bonus Action' : null) : tm.bonus ? 'slowed (Slow): it used its Bonus Action this turn, so it has no action' : null;
  };
  function actionWhy(e, ab) {
    if (!ownTurn(e)) return null;
    if (ab && ab.slot === 'bonus') return turnMark(e).bonus ? 'it has already used its Bonus Action this turn' : slowWhy(e, 'bonus');   // one Bonus Action a turn (autoBefore keeps the same mark)
    const sw = slowWhy(e, 'action'); if (sw) return sw;
    const c = actionCost(e, ab); if (!c) return null;
    const n = attacksPerAction(e), t = atkMark(e);
    return t.used + c > n + 1e-9 ? (t.why || (t.used ? `it has already attacked this turn${n > 1 ? ' (Multiattack)' : ''}` : spentWhy(e, n))) : null;
  }
  function spendAction(e, ab) {
    if (!ownTurn(e)) return;
    if (ab && ab.slot === 'bonus') { turnMark(e).bonus = true; return; }
    const c = actionCost(e, ab); if (!c) return;
    const t = atkMark(e); t.used += c; if (c >= attacksPerAction(e) - 1e-9 && !t.why) t.why = `it used ${ab.name} as its action this turn`;
  }
  M.attacksPerAction = attacksPerAction; M.actionWhy = actionWhy;
  M.useWhy = (e, ab) => { try { const st = stateOf(e, ab); return st.ready ? null : st.why; } catch (x) { return null; } };     // Recharge, uses per day (the action bar greys it, js/battle.js)
  // Its action went on something else (the AI's Dodge, a held action, a shove): no attacks are left this turn.
  M.useAction = (e, what) => { if (!ownTurn(e)) return; const t = atkMark(e); t.used = Math.max(t.used, attacksPerAction(e)); if (!t.why) t.why = `it used its action this turn${what ? ` (${what})` : ''}`; };
  // An ability that only takes the target's turns (Paralyzing Breath, Sleep) is wasted on a hero who can't act already.
  const wasted = (ab, m) => !ab.fail.eff.damage.length && ab.fail.eff.conds.some(c => INCAP.includes(c.name)) && INCAP.some(k => isOn(condsOf(m)[k]));
  const idsOf = t => t.concat(t.allies || []).map(x => x.id);       // who pick() chose, with the allies its area catches too
  function pick(e, ab, targets, prefId, r) {
    const ok = spare(targets.filter(m => memberUp(m))).filter(m => needsMet(e, ab, m) && inRange(e, ab, m.id) && canAttackTarget(r, m.id) && !wasted(ab, m));
    if (ab.area) {      // the heroes one area can catch (js/areas.js); one that deals damage stays clear of the sleepers it spares
      const keep = ab.fail.eff.damage.length ? P.members.filter(m => memberUp(m) && ours(m) && !ok.includes(m)) : [];
      return (ok.length && window.Areas && Areas.foeArea(e, ab, ok, keep, prefId)) || ok;
    }
    if (ab.spellKind === 'darts') return aimDarts(ab, ok, prefId);      // one entry per dart
    const fresh = ok.filter(m => !ab.fail.eff.conds.length || ab.fail.eff.damage.length || ab.fail.eff.conds.some(c => !isOn(condsOf(m)[c.name])));
    const pref = fresh.find(m => m.id === prefId) || fresh[0];
    return pref ? [pref].concat(fresh.filter(m => m !== pref)).slice(0, ab.count || 1) : [];      // ab.count: Compulsion, Bane, Hold Person upcast
  }
  // Walk into range when the Speed it has left covers it (off the terrain map; js/range.js).
  // A Cone or Line reaches less far on a diagonal than its range in squares: one that catches nobody from here comes a third closer.
  function approach(e, ab, targets) {
    if (!window.Range || !Range.foeApproach || ab.range === Infinity) return false;
    const near = targets.filter(m => memberUp(m)).sort((a, b) => distTo(e, a.id) - distTo(e, b.id))[0];
    return !!near && Range.foeApproach(e, near.id, /Cone|Line/.test(ab.who) && inRange(e, ab, near.id) ? Math.max(5, Math.floor(ab.range / 7.5) * 5) : ab.range);
  }
  const turnMark = e => { const k = `${S.combat.round}:${S.combat.turn}`; if (!e._ab || e._ab.key !== k) e._ab = { key: k, bonus: false, action: false }; return e._ab; };
  // ------------------------------------------------------------------
  // MOVE, THEN A NAMED ATTACK (a Jaculi's Spring, an Action; a Maelephant Nomad's Reckless Charge, a Bonus Action)
  // "It springs up to 30 ft in a straight line and makes a bite attack ... This attack has Advantage if it springs at least 10 ft. If
  // the attack hits, the bite deals an extra 7 (2d6) Piercing damage." / "It moves up to 40 ft towards a creature it can see and if it
  // moves at least 20 ft in a straight line, it may make a Claw attack. On a hit, the target takes an additional 14 (4d6) Force damage
  // and has the Prone condition." The move is its own (no Speed spent); the attack is the stat block's, with the extra dice.
  // Cost: an Action one is its whole action (no Multiattack beside it), a Bonus Action one leaves its attacks alone.
  // shortcut: the feet moved are the gap it closes on its target (the app keeps no direction), so a foe already in reach springs 0 ft; upgrade if the map tracks paths
  // ------------------------------------------------------------------
  const LUNGE = /\b(springs|moves|leaps|charges) up to (\d+) ft\b[^.]*?\bmakes? an? ([\w' ]+?) attack\b/i;
  const LUNGE_PRONE = { eff: { damage: [], conds: [{ name: 'prone' }], notes: [], escapeDC: 0, hp: null }, repeat: null, second: null };
  const lungeCache = new Map();
  function lungesOf(m) {
    if (!m) return [];
    if (!lungeCache.has(m)) {
      const out = [];
      [['actions', 'action'], ['bonusActions', 'bonus']].forEach(([g, slot]) => (m[g] || []).forEach(a => {
        const t = a.text || '', x = a.toHit === undefined && !a.save && !/\bDC \d+/.test(t) ? LUNGE.exec(t) : null; if (!x) return;
        const base = [...(m.actions || []), ...(m.bonusActions || [])].find(b => b.toHit !== undefined && b.name.toLowerCase() === x[3].toLowerCase()); if (!base) return;
        const need = /if it (?:springs|moves|leaps|charges) at least (\d+) ft[^.]*?\bit may make\b/i.exec(t), adv = /has Advantage if it (?:springs|moves|leaps|charges) at least (\d+) ft/i.exec(t);
        const ex = /(?:an )?(?:extra|additional) \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) (\w+) damage/i.exec(t);
        out.push({ name: a.name, slot, text: t, verb: x[1].toLowerCase(), feet: +x[2], attack: base.name, min: need ? +need[1] : 0, advMin: adv ? +adv[1] : null,
          extra: ex ? { dice: ex[1].replace(/\s/g, ''), type: ex[2].toLowerCase() } : null, prone: /has the Prone condition/i.test(t) });
      }));
      lungeCache.set(m, out);
    }
    return lungeCache.get(m);
  }
  const lunges = e => lungesOf(def(e));
  M.lungesOf = lungesOf;      // an ally in that stat block (a Beast form, a sidekick, a summoned creature): js/wildshape.js W.special
  const lungeBase = (e, L) => (e.attacks || []).find(a => a.name === L.attack && !a.lunge);
  const gridTo = (e, mid) => !!(window.BattleMap && BattleMap.active() && window.Terrain && BattleMap.feet(e, mid) !== null);
  // the feet it has to cover to get its attack in reach of hero mid (Infinity: no way there)
  const lungeGap = (e, base, mid) => { const reach = Math.max(5, parseInt(base.reach) || 5); return gridTo(e, mid) ? Terrain.need(e, mid, reach) : Math.max(0, distTo(e, mid) - reach); };
  // Why it can't use it on hero mid now (null: it can). anyDist: not counting that the hero is too far for it (autoLunge walks up first).
  function lungeWhy(e, L, mid, anyDist) {
    const base = lungeBase(e, L), m = P.members.find(x => String(x.id) === String(mid)), r = enemyRestrictions(e);
    if (!base) return `it has no ${L.attack} attack`;
    if (!m || !memberUp(m)) return 'nobody to attack';
    const blocked = blockReason(r, ['attack', L.slot === 'bonus' ? 'bonus' : 'action']) || cantAttackWhy(r, m.id); if (blocked) return blocked;
    if (!M.attackReady(e, base)) return M.attackWhy(e, base);
    if (ownTurn(e)) {
      if (L.slot === 'bonus') { if (turnMark(e).bonus) return 'it has already used its Bonus Action this turn'; const sw = slowWhy(e, 'bonus'); if (sw) return sw; }
      else { if (e._mv && e._mv.key === `${S.combat.round}:${S.combat.turn}` && e._mv.dashed) return 'it used its action to Dash'; const aw = actionWhy(e, L); if (aw) return aw; }
    }
    const gap = lungeGap(e, base, m.id);
    if (gap > 0 && window.Range && Range.foeSpeed && !Range.foeSpeed(e)) return "it can't move";
    if (gap > L.feet && !(anyDist && gap !== Infinity)) return gap === Infinity ? `there is no way to ${memberName(m)}` : `it would have to cover ${gap} ft to reach ${memberName(m)}, and it ${L.verb} ${L.feet} ft at most`;
    if (gap < L.min) return `it needs a ${L.min} ft run in a straight line, and ${memberName(m)} is ${distTo(e, m.id)} ft away`;
    return null;
  }
  const lungeTip = L => `${L.name}${L.slot === 'bonus' ? ' (Bonus Action)' : ' (its whole action)'}: ${L.text}`;
  // for the card's buttons (M.buttonsHTML) and the bar of a foe played by hand (js/battle.js foeItems): sel is the hero it would go for
  M.lungeList = (e, sel) => lunges(e).map(L => { const base = lungeBase(e, L); return { name: L.name, slot: L.slot, sub: `${base ? `+${base.toHit}` : ''}${L.extra ? ` · +${L.extra.dice} ${L.extra.type}` : ''}`, why: lungeWhy(e, L, sel || P.activeId), tip: lungeTip(L) }; });
  M.lungeWhy = (id, i, mid) => { const e = foe(id), L = e && lunges(e)[i]; return L ? lungeWhy(e, L, mid || P.activeId) : 'no such action'; };
  // By hand (its button) and Auto (M.autoBefore): pay for it, move, attack. True when it was used.
  M.lunge = (id, i, mid) => {
    try {
      const e = foe(id), L = e && live(e) ? lunges(e)[i] : null; if (!L) return false;
      const m = P.members.find(x => String(x.id) === String(mid || P.activeId)), why = lungeWhy(e, L, m ? m.id : mid);
      if (why) { logMsg(`🚫 ${e.name} can't use ${L.name}: ${why}.`); return false; }
      const base = lungeBase(e, L), reach = Math.max(5, parseInt(base.reach) || 5);
      if (ownTurn(e)) { if (L.slot === 'bonus') turnMark(e).bonus = true; else { spendAction(e, L); turnMark(e).action = true; } }
      const strike = ran => {
        if (!live(e) || !memberUp(m)) { saveData(); render(); return; }
        const adv = L.advMin !== null && ran >= L.advMin;
        logMsg(`🐾 **${e.name}: ${L.name}**${L.slot === 'bonus' ? ' (Bonus Action)' : ''}: it ${L.verb} ${ran} ft at ${memberName(m)}, then makes its ${base.name} attack${adv ? ' with Advantage' : ''}${L.extra || L.prone ? ` (a hit${L.extra ? ` deals ${L.extra.dice} ${L.extra.type} more` : ''}${L.extra && L.prone ? ' and' : ''}${L.prone ? ' knocks the target Prone' : ''})` : ''}.`);
        const tmp = Object.assign({}, base, { damage: (base.damage || []).concat(L.extra ? [{ dice: L.extra.dice, type: L.extra.type }] : []), lunge: { name: L.name, adv: adv ? `${L.name} (${ran} ft)` : '', prone: L.prone } });
        e.attacks = (e.attacks || []).concat([tmp]);
        try { enemyAttack(e.id, e.attacks.indexOf(tmp), m.id); } finally { e.attacks = e.attacks.filter(x => x !== tmp); }
        saveData(); render();
      };
      const gap = lungeGap(e, base, m.id);
      if (!gap) strike(0);
      else if (gridTo(e, m.id)) { const plan = Terrain.reachPlan(e, m.id, reach); Terrain.go(e, plan.path, spent => strike(spent)); }      // walls, terrain and Opportunity Attacks on the way (js/terrain.js, js/reactions.js)
      else { e.dist = distTo(e, m.id) - gap; strike(gap); }
      return true;
    } catch (x) { console.error('Monsters.lunge', x); return false; }
  };
  // The hero is too far to spring at from here: it walks up first on its Speed, only as far as lets the spring cover the rest (far ft),
  // then go(). False, and nothing moved: the Speed it has left doesn't get it there. On the grid map the walk can pause for an
  // Opportunity Attack's question, so go() is a callback (as M.lunge's own move).
  function walkUp(e, L, base, mid, far, go) {
    const left = (window.Range && Range.foeSpeed ? Range.foeSpeed(e) : 0) - movedThisTurn(e); if (!(far > 0) || far > left) return false;
    if (!gridTo(e, mid)) { if (!Range.foeApproach(e, mid, distTo(e, mid) - far)) return false; go(); return true; }
    const plan = Terrain.reachPlan(e, mid, Math.max(5, parseInt(base.reach) || 5)); if (!plan) return false;
    const part = Terrain.cut(e, plan.path.slice(0, plan.path.findIndex(q => plan.cost - q.ft <= L.feet) + 1), left);
    if (!part.length || plan.cost - part[part.length - 1].ft > L.feet) return false;      // no square to stop on that is near enough
    Terrain.go(e, part, spent => { Range.foeSpend(e, spent); if (spent) logMsg(`👣 ${e.name} moves ${spent} ft closer (now ${distTo(e, mid)} ft away).`); if (live(e)) go(); else { saveData(); render(); } });
    return true;
  }
  // Auto: a Bonus Action one whenever it can; an Action one when it does at least what its attacks would. Slowed (the Slow spell: an
  // action or a Bonus Action, not both), a Bonus Action one is all it does this turn.
  function autoLunge(e, prefId, r, tm) {
    let acted = false;
    lunges(e).forEach((L, i) => {
      if (acted || !live(e) || (L.slot === 'bonus' ? tm.bonus : tm.action)) return;
      const base = lungeBase(e, L), go = () => M.lunge(e.id, i, prefId);
      if (L.slot !== 'bonus' && (!base || atkAvg(base, e) + (L.extra && window.SRDEngine && SRDEngine.dice ? SRDEngine.dice.average(L.extra.dice) : 0) < routineAvg(e))) return;
      const used = !lungeWhy(e, L, prefId) ? go() : !lungeWhy(e, L, prefId, true) && walkUp(e, L, base, prefId, lungeGap(e, base, prefId) - L.feet, go);
      if (used && (L.slot !== 'bonus' || slowed(e))) acted = true;
    });
    return acted;
  }
  // Before its attacks. Returns null (nothing used), {action: true} (that was its action) or {replace: n} (n attacks fewer).
  M.autoBefore = (e, targets, prefId) => {
    try {
      if (!live(e) || !S.combat.active) return null;
      const r = enemyRestrictions(e), tm = turnMark(e);
      if (lunges(e).length && autoLunge(e, prefId, r, tm)) return { action: true };      // a Jaculi's Spring
      const all = abilities(e).filter(ab => ab.auto); if (!all.length) return null;
      const ref = multiRef(e);
      const ready = ab => stateOf(e, ab).ready;
      // a Bonus Action ability, when someone qualifies. Slowed (the Slow spell: an action or a Bonus Action, not both): only when it is
      // worth more than the one attack Slow leaves it, and then it is all it does this turn.
      if (!tm.bonus && !r.blocked.bonus) {
        const b = all.filter(ab => ab.slot === 'bonus' && ready(ab)).map(ab => ({ ab, t: pick(e, ab, targets, prefId, r) })).find(x => x.t.length), slow = slowed(e);
        if (b && (!slow || spellWorth(e, b.ab, b.t) > Math.max(0, ...(e.attacks || []).map(a => atkAvg(a, e)))) && use(e, b.ab, idsOf(b.t))) { tm.bonus = true; if (slow) return { action: true }; }
      }
      if (r.blocked.action || tm.action || !live(e)) return null;
      const acts = all.filter(ab => ab.slot === 'action' && ready(ab));
      const limited = acts.filter(ab => (ab.recharge || ab.perDay) && (ref[ab.name] || {}).mode !== 'add').sort((a, b) => b.avg - a.avg);
      const atWill = acts.filter(ab => !ab.recharge && !ab.perDay && ((!(e.attacks || []).length && !ref[ab.name]) || ['replace', 'instead'].includes((ref[ab.name] || {}).mode)));
      for (const ab of limited.concat(atWill)) {
        let t = pick(e, ab, targets, prefId, r);
        if (!t.length && (ab.recharge || ab.perDay) && approach(e, ab, targets.filter(m => !wasted(ab, m)))) t = pick(e, ab, targets, prefId, r);
        const md = ref[ab.name] || {};
        if (!t.length || (md.mode === 'instead' && ab.area && t.length < 2 && (e.attacks || []).length)) continue;
        // a spell is not worth its action when its claws do more to a hero within reach; a spell attack is rolled with Disadvantage there
        if (ab.spell && t.length && (e.attacks || []).length && t.some(m => distTo(e, m.id) <= 5)) {
          if (ab.spellKind === 'attack') continue;
          if (ab.fail.eff.damage.length && !ab.fail.eff.conds.length && ab.avg * (ab.area || ab.count > 1 ? t.length : 1) < (md.mode === 'replace' ? routineAvg(e) / 2 : routineAvg(e))) continue;
        }
        if (!use(e, ab, idsOf(t))) continue;
        if (md.mode === 'instead') for (let k = 1; k < md.times && live(e); k++) { const t2 = pick(e, ab, targets, prefId, r); if (!t2.length || !stateOf(e, ab).ready) break; use(e, ab, idsOf(t2)); }
        if (md.mode === 'replace') return { replace: md.n };
        tm.action = true; return { action: true };
      }
      // At Will spells its Multiattack doesn't name (the Night Hag's Magic Missile, a Silver Dragon's Hold Monster): its whole action, when
      // the best of them is worth more than its attacks on the hero it picked. Not one that would end a spell it concentrates on.
      const main = targets.find(m => m.id === prefId) || targets[0];
      const free = !main || !(e.attacks || []).length ? [] : acts.filter(ab => ab.spell && !ab.recharge && !ab.perDay && !ref[ab.name] && !(ab.conc && e.conc))
        // a condition on one hero: weighed for each of them, since the one it picked may be immune
        .flatMap(ab => (ab.area || ab.fail.eff.damage.length ? [prefId] : [main.id].concat(targets.map(m => m.id))).map(id => { const t = pick(e, ab, targets, id, r); return { ab, t, worth: spellWorth(e, ab, t) }; })).sort((a, b) => b.worth - a.worth);
      if (free.length && free[0].worth > routineAvg(e, main) && use(e, free[0].ab, idsOf(free[0].t))) { tm.action = true; return { action: true }; }
      return null;
    } catch (x) { console.error('Monsters.autoBefore', x); return null; }
  };
  // Its attacks for one Attack action, as indexes into e.attacks: what its Multiattack says, with attack idx in it when an option has it.
  M.multiattack = (e, idx, tid) => {
    const m = def(e), atks = e.attacks || [], ma = m && (m.actions || []).find(a => /^multiattack/i.test(a.name));
    // a pounce it has run up for (a Crag Cat's or a Kamadan's Claw, then its Bonus Action attacks): the attack, or the option, that makes it
    // (the feet it has moved, plus those it will still close on hero tid: enemyAttack moves it up)
    const run = a => movedThisTurn(e) + (tid !== undefined && window.Range ? Math.max(0, Range.dist(e, tid) - (a.reach || 5)) : 0);
    const pj = atks[idx] && atks[idx].kind !== 'ranged' ? atks.findIndex(a => { const r = riderFor(e, a); const need = r && r.again ? r.freeRun || (r.gate && r.gate.charge) : 0; return need && run(a) >= need && M.attackReady(e, a); }) : -1;
    if (!ma) return [pj >= 0 ? pj : idx];
    const desc = ma.desc || ma.text || '';
    // "two Claw attacks", and the Tarrasque's "three other attacks, using Claw or Tail in any combination"
    const parse = cl => { const out = []; for (const x of cl.matchAll(/\b(one|two|three|four|five|six)\s+(?:other attacks, using ([A-Z]\w+)|([A-Z][\w'’ -]*?)\s+attacks?\b)/g)) { const i = atks.findIndex(a => a.name.toLowerCase() === (x[2] || x[3]).toLowerCase()); if (i >= 0) for (let k = 0; k < NUMS[x[1].toLowerCase()]; k++) out.push(i); } return out; };
    const options = desc.split(/,?\s+or\s+(?=it\s)/i).map(parse).filter(l => l.length);
    return (pj >= 0 && options.find(l => l.includes(pj))) || options.find(l => l.includes(idx)) || options[0] || Array(attacksPerAction(e)).fill(idx);      // "two Javelin or Morningstar attacks"
  };
  // An Auto monster's attacks after autoBefore (pre), from the sheet's own tactics (js/party.js) and the Toolbox AI's (solo/dm.js): at hero
  // tid, then at another target when that one drops or it just put them to sleep (an Incubus's Nightmare). Returns how many it set out to make.
  M.routine = (e, idx, targets, tid, pre) => {
    let seq = pre && pre.action ? [] : M.multiattack(e, idx, tid);
    if (pre && pre.replace) seq = seq.slice(0, Math.max(0, seq.length - pre.replace));
    if (slowed(e)) seq = seq.slice(0, 1);      // Slow: one attack only (js/spellrules.js)
    const atks = e.attacks || [], ready = j => atks[j] && M.attackReady(e, atks[j]);
    seq.forEach((i, n) => {
      if (n && enemyRestrictions(e).blocked.attack) return;                   // Confusion: its one attack is made
      if (!ready(i)) i = atks.reduce((b, a, j) => ready(j) && (b < 0 || atkAvg(a, e) > atkAvg(atks[b], e)) ? j : b, -1);   // a spent Recharge attack: its best ready one
      if (i < 0) return;
      const up = spare(targets.filter(m => memberUp(m))); let tgt = up.find(m => m.id === tid) || up[0];
      // an attack that holds a hero ("can't constrict another target") is made against that hero; if they are down, another attack is made
      if (tgt && holdWhy(e, atks[i], tgt.id)) { const mine = up.find(m => !holdWhy(e, atks[i], m.id)); if (mine) tgt = mine; else i = atks.reduce((b, a, j) => ready(j) && !holdWhy(e, a, tgt.id) && (b < 0 || atkAvg(a, e) > atkAvg(atks[b], e)) ? j : b, -1); }
      if (i >= 0 && tgt && e.hp > 0) enemyAttack(e.id, i, tgt.id);
    });
    return seq.length;
  };
  // A turn with no attack to make and no save ability to use (js/party.js autoMonsterTurn): what its stat block gives it instead.
  // It keeps the hero it already holds (a Trapper's Smother: one creature at a time), else uses its first action that needs no roll
  // and has no limit (a Chwinga's Natural Shelter, a Seahorse's Bubble Dash), else a Reaction of its own (a Shrieker's Shriek).
  // Nothing is rolled: the text is read out for the table to apply, in full the first time. False: the stat block has nothing.
  M.idlePick = e => {
    const m = def(e); if (!m) return null;
    const hold = abilities(e).find(ab => ab.fail && ab.fail.eff.conds.some(c => c.name === 'grappled'));
    const held = hold ? P.members.filter(x => memberUp(x) && needsMet(e, { needs: { by: ['grappled'] } }, x)) : [];
    if (held.length) return { hold, held };
    if (abilities(e).length || (e.attacks || []).length) return null;      // it has something to roll, only not now: it holds its turn
    const plain = a => a.text && a.toHit === undefined && !a.save && !a.perDay && !a.recharge && !/^(multiattack|spellcasting)$/i.test(a.name);
    const act = (m.actions || []).find(plain), re = act ? null : (m.reactions || []).find(a => a.text && !/\b(?:hit|missed|attacked|damaged?|takes damage)\b/i.test(a.text));
    return act || re ? { act: act || re, reaction: !act } : null;
  };
  M.idle = e => {
    if (!live(e)) return false;
    const p = M.idlePick(e); if (!p) return false;
    if (p.hold) { logMsg(`👹 ${e.name} keeps **${p.hold.name}** on ${p.held.map(x => memberName(x)).join(' and ')}.`); noteLine(e, p.hold.name, p.hold.fail.eff.notes); return true; }
    const again = e._idle === p.act.name; e._idle = p.act.name;
    logMsg(again ? `👹 ${e.name}: **${p.act.name}** again (as above; it has no attacks).` : `👹 **${e.name}: ${p.act.name}**${p.reaction ? ' (Reaction)' : ''}\n📜 *by hand:* ${p.act.text}`);
    return true;
  };
  // After its attacks: the abilities its Multiattack adds ("...and uses Constrict").
  M.autoAfter = (e, targets, prefId) => {
    try {
      if (!live(e) || !S.combat.active) return false;
      const r = enemyRestrictions(e); if (r.blocked.action) return false;
      const ref = multiRef(e); let did = false, eitherDone = false;
      abilities(e).filter(ab => ab.auto && ab.slot === 'action' && (ref[ab.name] || {}).mode === 'add').forEach(ab => {
        const md = ref[ab.name]; if (md.either && eitherDone) return;
        for (let i = 0; i < md.times; i++) {
          if (!live(e) || !stateOf(e, ab).ready) break;
          const t = pick(e, ab, targets, prefId, r); if (!t.length) break;
          if (use(e, ab, idsOf(t))) { did = true; if (md.either) eitherDone = true; }
        }
      });
      // a pounce that knocked its target Prone this turn: one more attack on it as a Bonus Action (set by M.onHit)
      const ag = e._again, m = ag && P.members.find(x => String(x.id) === String(ag.mid));
      againNames(ag).slice().forEach((name, k, all) => {
        const i = (e.attacks || []).findIndex(a => a.name === name);
        if (i < 0 || !live(e) || (r.blocked.bonus && !ag.free) || r.blocked.attack || !againOk(e, e.attacks[i]) || !m || !memberUp(m) || !isOn(condsOf(m).prone)) return;
        if (!ag.said) logMsg(`🐾 ${e.name} pounces on ${memberName(m)}, who is Prone: ${all.length > 1 ? `a ${all.join(' and a ')}` : `one more ${name}`} attack${ag.free ? ' (it costs no action)' : ' as a Bonus Action'}.`);
        ag.said = true; enemyAttack(e.id, i, m.id); did = true;
      });
      return did;
    } catch (x) { console.error('Monsters.autoAfter', x); return false; }
  };

  // A hero's Sleep (2024): "the spell ends on a target if ... someone within 5 feet of it takes an action to shake it out of the
  // spell's effect". At the start of its turn (the AI's, js/party.js and solo/dm.js) a foe does that for a sleeping ally when
  // it isn't mindless (Intelligence 3 or more) and the sleeper is worth its action (at least half its own Hit Point maximum).
  // Off the map two foes are as far apart as their distances from the party differ (Range.foeJoin). True when its action went on it.
  M.shakeAwake = e => {
    try {
      if (!live(e) || !S.combat.active || enemyRestrictions(e).blocked.action) return false;
      const m = def(e); if (m && m.abilities && (parseInt(m.abilities.int) || 0) < 3) return false;
      const hpMax = x => parseInt(x.maxHp) || parseInt(x.hp) || 0;
      const poison = x => ((x.conditions || {}).unconscious || {}).wake === 1;      // a hero's sleep poison (js/poisons.js)
      const held = x => isOn((x.conditions || {}).unconscious) && (x.spellHolds || []).find(h => h.wake && (h.conds || []).includes('unconscious'));      // Eyebite's Asleep, a Sleep Breath (js/spellrules.js)
      const asleep = S.enemies.filter(x => x !== e && live(x) && ((x.spellSave && /^(sleep|asleep)$/.test(x.spellSave.mode) && x.conditions && x.conditions[x.spellSave.cond]) || poison(x) || held(x)) && hpMax(x) * 2 >= hpMax(e));
      const gap = x => (window.BattleMap && BattleMap.active() ? BattleMap.between(e, x) : null);
      const speed = Range.foeSpeed(e), apart = x => (gap(x) === null ? Math.abs(Range.dist(e) - Range.dist(x)) : gap(x));
      const x = asleep.filter(x => apart(x) - 5 <= speed).sort((a, b) => hpMax(b) - hpMax(a))[0]; if (!x) return false;
      if (gap(x) === null) { if (!Range.foeJoin(e, x)) return !live(e); }
      else if (gap(x) > 5) {
        const n = BattleMap.approach(e, x, speed, 5); if (n) logMsg(`👣 ${e.name} moves ${n} ft toward ${x.name}.`);
        if (gap(x) > 5) return false;     // shortcut: a blocked path leaves it short; the rest of its turn plays as usual
      }
      const h = !(x.spellSave && /^(sleep|asleep)$/.test(x.spellSave.mode)) && !poison(x) && held(x);
      if (h && window.SpellFX && SpellFX.releaseHold) {
        SpellFX.releaseHold(x, h, `👋 **${e.name}** uses its action to shake **${x.name}** awake: ${h.spell} ends on it.`);
        M.useAction(e, `shaking ${x.name} awake`); saveData(); render(); if (typeof renderEnemies === 'function') renderEnemies();
        return true;
      }
      const ss = poison(x) ? { cond: 'unconscious', spell: x.conditions.unconscious.source } : x.spellSave; delete x.conditions[ss.cond]; if (ss === x.spellSave) delete x.spellSave;
      const c = String(ss.by) === String(P.activeId) ? S.concentration : ((memberById(ss.by) || {}).data || {}).concentration;
      if (c && c.conds) c.conds = c.conds.filter(k => String(k.enemyId) !== String(x.id));
      logMsg(`👋 **${e.name}** uses its action to shake **${x.name}** awake: ${ss.by === undefined ? `the sleep of ${ss.spell}` : ss.spell} ends on it.`);
      M.useAction(e, `shaking ${x.name} awake`);
      if (ss.by !== undefined && window.Spells && Spells.concFreed) Spells.concFreed(ss.by, ss.spell);     // nobody left asleep: the caster's Concentration ends
      saveData(); render(); if (typeof renderEnemies === 'function') renderEnemies();
      return true;
    } catch (x) { console.error('Monsters.shakeAwake', x); return false; }
  };

  // ------------------------------------------------------------------
  // THE ENEMY CARD (js/battle.js)
  // ------------------------------------------------------------------
  M.picking = null;           // { eid, idx, ids: [member ids] } while the DM ticks who stands in an area
  const upMembers = () => P.members.filter(m => memberUp(m));
  // The buttons under a foe's attacks on its turn. sel: the hero picked in the card's target list.
  M.buttonsHTML = (e, sel) => {
    const list = abilities(e), lg = lunges(e), dr = drainAct(e); if (!list.length && !lg.length && !dr && !(castingOf(e) && castingOf(e).other.length)) return '';
    const r = enemyRestrictions(e), dw = dr && M.drainWhy(e);
    let html = (dr ? `<button class="mini-btn bt-abil ${dw ? 'blocked' : ''}" title="${esc(dw ? `Can't use it: ${dw}` : `${dr.name}: ${dr.dmg.map(d => `${d.dice} ${cap(d.type)}`).join(' + ')} to the hero it is attached to${dr.heal ? `; it regains as many Hit Points` : ''}. Its action.`)}" onclick="Monsters.drain(${e.id})">🦇 ${esc(dr.name)} · ${esc(dr.dmg[0].dice)}</button>` : '') + M.lungeList(e, sel).map((L, i) => `<button class="mini-btn bt-abil ${L.why ? 'blocked' : ''}" title="${esc(L.why ? `Can't use it: ${L.why}` : L.tip)}" onclick="Monsters.lunge(${e.id}, ${i}, '${sel || ''}')">🐾 ${esc(L.name)} · ${esc(L.sub)}${L.slot === 'bonus' ? ' · Bonus' : ''}</button>`).join('') + list.map((ab, i) => {
      const st = stateOf(e, ab), blocked = r.blocked[ab.slot === 'bonus' ? 'bonus' : 'action'];
      const why = blocked ? `Can't act: ${blocked}` : !st.ready ? `Can't use it: ${st.why}` : '';
      const tip = `${ab.name}${ab.tag ? ` (${ab.tag})` : ''}: ${ab.spellKind === 'attack' ? `spell attack +${ab.toHit}` : ab.spellKind === 'darts' ? `${ab.rays} darts that always hit` : `${ABILITY_NAMES[ab.abil] || ab.abil} save DC ${ab.dc}`}${ab.who ? `, ${ab.who}` : ''}.${ab.needs ? ` Needs a target that is ${needsText(ab)}.` : ''}${ab.slot === 'bonus' ? ' Bonus Action.' : ''}`;
      return `<button class="mini-btn bt-abil ${why ? 'blocked' : ''} ${M.picking && M.picking.eid === e.id && M.picking.idx === i ? 'on' : ''}" title="${esc(why || tip)}" onclick="Monsters.click(${e.id}, ${i}, '${sel || ''}')">${ab.spell ? '🔮' : ab.area ? '💥' : '✴️'} ${esc(ab.name)} · ${ab.spellKind === 'attack' ? `+${ab.toHit}${ab.rays > 1 ? ` ×${ab.rays}` : ''}` : ab.spellKind === 'darts' ? `×${ab.rays}` : `${ab.abil.toUpperCase()} ${ab.dc}`}${st.label ? ` · ${st.label}` : ''}</button>`
        + (!st.ready && !st.held ? `<button class="mini-btn ghost bt-abil-reset" title="Make ${esc(ab.name)} ready again by hand" onclick="Monsters.reset(${e.id}, ${i})">↻</button>` : '');
    }).join('');
    const cs = castingOf(e); if (cs && cs.other.length) html += `<span class="muted bt-leg-n" title="${esc(`Its other spells, to play by hand (save DC ${cs.dc}): ${cs.other.join(', ')}`)}">🔮 +${cs.other.length} by hand</span>`;
    const pk = M.picking && M.picking.eid === e.id && !M.picking.leg ? M.picking : null, ab = pk && list[pk.idx];
    if (ab) html += pickRow(e, ab, pk);
    return html;
  };
  // By hand, on the map: the foes of its own side its area could catch, and who the ticks start with: the heroes in range and the
  // allies in the placement that catches the most of them.
  const alliesNear = (e, ab) => (ab.area && window.Areas && Areas.parse(ab.spell ? ab.text : ab.who) ? foesWithin(e, ab.range).filter(x => !Areas.sparesFoe(ab, x)) : []);
  // creatures of its choice (Compulsion, Hold Person upcast): the heroes in range, the one picked on its card first, as many as it may target
  const choiceStart = (e, ab, up, sel) => { const near = up.filter(m => inRange(e, ab, m.id)); return near.filter(m => m.id === sel).concat(near.filter(m => m.id !== sel)).slice(0, ab.count).map(m => m.id); };
  const areaStart = (e, ab, up) => { const near = up.filter(m => inRange(e, ab, m.id)), pl = near.length && alliesNear(e, ab).length ? Areas.foeArea(e, ab, near, [], null, true) : null; return idsOf(Object.assign(near, { allies: (pl && pl.allies) || [] })); };
  function pickRow(e, ab, pk) {
    let html = '';
    if (ab.spellKind === 'darts') return `<div class="bt-abil-pick"><span class="muted">${esc(ab.name)}: ${ab.rays} darts. Click a hero to send one more at them.</span>${upMembers().map(m => {
      const can = inRange(e, ab, m.id), n = pk.ids.filter(x => x === m.id).length;
      return `<button class="mini-btn ${n ? 'on' : ''} ${can ? '' : 'blocked'}" title="${esc(can ? `One more dart at ${memberName(m)}` : `Out of range: ${distTo(e, m.id)} ft away, it reaches ${ab.range} ft`)}" onclick="Monsters.togglePick('${m.id}')">🎯 ${esc(memberName(m))} ×${n}</button>`;
    }).join('')}<button class="mini-btn" onclick="Monsters.firePick()" title="Cast it with the darts as shown">▶ Cast</button><button class="mini-btn ghost" onclick="Monsters.picking=null;Battle.render()" aria-label="Cancel">✕</button></div>`;
    {
      html += `<div class="bt-abil-pick"><span class="muted">${esc(ab.name)}: ${ab.area ? 'who is in the area?' : `who does it target${ab.count < Infinity ? ` (up to ${ab.count})` : ''}?`}</span>${upMembers().map(m => {
        const can = inRange(e, ab, m.id), on = pk.ids.includes(m.id);
        return `<button class="mini-btn ${on ? 'on' : ''} ${can ? '' : 'blocked'}" title="${esc(can ? (on ? (ab.area ? 'In the area' : 'Targeted') : (ab.area ? 'Not in the area' : 'Not targeted')) : `Out of range: ${distTo(e, m.id)} ft away, it reaches ${ab.range} ft`)}" onclick="Monsters.togglePick('${m.id}')">${on ? '☑' : '☐'} ${esc(memberName(m))}</button>`;
      }).join('')}${alliesNear(e, ab).map(x => { const on = pk.ids.includes(x.id); return `<button class="mini-btn ${on ? 'on' : ''}" title="Its own side: ${on ? 'in the area' : 'not in the area'}" onclick="Monsters.togglePick(${x.id})">${on ? '☑' : '☐'} 👹 ${esc(x.name)}</button>`; }).join('')}<button class="mini-btn" onclick="Monsters.firePick()" title="Roll the saves">▶ Use on ${pk.ids.length}</button><button class="mini-btn ghost" onclick="Monsters.picking=null;Battle.render()" aria-label="Cancel">✕</button></div>`;
    }
    return html;
  }
  // A line on the card for abilities with limited uses, so a spent breath weapon shows on Auto turns too.
  M.cardHTML = e => {
    if (!live(e)) return '';
    const list = abilities(e).filter(ab => ab.recharge || ab.perDay); if (!list.length && !legendLine(e) && !traitLine(e)) return '';
    return `<div class="bt-abil-line">${legendLine(e)}${traitLine(e)}${list.map(ab => { const st = stateOf(e, ab); return `<span class="${st.ready ? 'ready' : 'spent'}" title="${esc(`${ab.name}${ab.tag ? ` (${ab.tag})` : ''}: ${st.ready ? 'ready' : st.why}`)}">${st.ready ? '●' : '○'} ${esc(ab.name)}${ab.perDay ? ` ${st.label}` : ''}</span>`; }).join('')}</div>`;
  };
  M.click = (id, idx, sel) => {
    const e = foe(id), ab = e && abilities(e)[idx]; if (!ab) return;
    if (M.picking && M.picking.eid === e.id && M.picking.idx === idx) { M.picking = null; render(); return; }
    const st = stateOf(e, ab); if (!st.ready) { logMsg(`🚫 ${e.name} can't use ${ab.name}: ${st.why}.`); return; }
    const up = upMembers(); if (!up.length) return;
    // nobody in range: it walks closer first when its Speed allows
    if (!up.some(m => inRange(e, ab, m.id))) approach(e, ab, up);
    if (ab.area && (up.length > 1 || alliesNear(e, ab).length)) { M.picking = { eid: e.id, idx, ids: areaStart(e, ab, up) }; render(); return; }
    if (ab.count > 1 && up.length > 1) { M.picking = { eid: e.id, idx, ids: choiceStart(e, ab, up, sel) }; render(); return; }
    const m = ab.area ? up[0] : (memberById(sel) && memberUp(memberById(sel)) ? memberById(sel) : up[0]);
    if (!inRange(e, ab, m.id)) { logMsg(`🚫 ${e.name} can't reach ${memberName(m)} with ${ab.name}: ${distTo(e, m.id)} ft away, it reaches ${ab.range} ft. Move it closer first.`); return; }
    if (!needsMet(e, ab, m)) logMsg(`*${ab.name} is meant for a target that is ${needsText(ab)}.*`);
    // darts: all at that hero to start with, then split on the card (pickRow)
    if (ab.spellKind === 'darts' && up.filter(x => inRange(e, ab, x.id)).length > 1) { M.picking = { eid: e.id, idx, from: m.id, ids: Array(ab.rays).fill(m.id) }; render(); return; }
    M.picking = null; use(e, ab, [m.id]);
  };
  M.togglePick = mid => {
    const pk = M.picking; if (!pk) return; const e = foe(pk.eid), ab = e && (pk.leg ? legAbility(e, pk.idx) : abilities(e)[pk.idx]); if (!ab) { M.picking = null; render(); return; }
    if (ab.spellKind === 'darts' && inRange(e, ab, mid)) {      // one dart moves to mid: from the hero first aimed at, else from whoever has the most
      const n = id => pk.ids.filter(x => x === id).length, others = pk.ids.filter(x => x !== mid).sort((a, b) => n(b) - n(a));
      const i = pk.ids.indexOf(others.includes(pk.from) ? pk.from : others[0]); if (i >= 0) pk.ids[i] = mid;
    } else if (pk.ids.includes(mid)) pk.ids = pk.ids.filter(x => x !== mid);
    else if (!ab.area && ab.count > 1 && pk.ids.length >= ab.count) logMsg(`🚫 ${ab.name} targets up to ${ab.count} creatures: untick one first.`);
    else if (!isMemberId(mid) || inRange(e, ab, mid)) pk.ids.push(mid);
    else logMsg(`🚫 ${memberName(memberById(mid))} is out of range of ${ab.name}: ${distTo(e, mid)} ft away, it reaches ${ab.range} ft.`);
    render();
  };
  M.firePick = () => {
    const pk = M.picking; if (!pk) return; const e = foe(pk.eid), ab = e && (pk.leg ? legAbility(e, pk.idx) : abilities(e)[pk.idx]);
    if (!ab || !pk.ids.length) { if (ab) logMsg(`🚫 ${ab.name}: tick who is in the area first.`); return; }
    M.picking = null;
    if (pk.leg) legendary(e, pk.idx, pk.ids); else use(e, ab, pk.ids);
  };

  // ------------------------------------------------------------------
  // LEGENDARY ACTIONS AND LEGENDARY RESISTANCE
  // e.leg = { used, once: {name: true} } for the round; it refills at the start of the creature's own turn.
  // ------------------------------------------------------------------
  const legPlans = new Map();
  function legPlan(e, a) {
    if (legPlans.has(a)) return legPlans.get(a);
    const t = a.text || ''; const p = { name: a.name, text: t, once: /can't take this action again/i.test(t), kind: 'text', move: 0 };
    const mv = /moves up to (half )?its Speed/i.exec(t), tp = /teleports? up to (\d+) feet/i.exec(t);
    p.move = mv ? (mv[1] ? 'half' : 'full') : tp ? +tp[1] : 0;
    const at = /makes one ([A-Z][\w' -]+?)(?: or ([A-Z][\w' -]+?))? attack/.exec(t), us = /\buses ([A-Z][\w' -]+?)(?=\.| and |,|$)/.exec(t);
    const ca = /(?:to cast|\bcasts) ([A-Z][A-Za-z' ]+?)(?: \(level (\d) version\))?(?=[,.]| on | using|$)/.exec(t);
    if (a.save && a.save.dc && a.toHit === undefined) { p.kind = 'save'; p.ab = planOf(a, 'legendary'); }
    else if (ca) { p.kind = 'cast'; p.ref = ca[1].trim(); p.level = +(ca[2] || 0); p.dc = +((/spell save DC (\d+)/i.exec(t) || [])[1] || 0); }
    else if (at) { p.kind = 'attack'; p.attacks = [at[1], at[2]].filter(Boolean); }
    else if (us && !/^Spellcasting/i.test(us[1])) { p.kind = 'use'; p.ref = us[1].trim(); }
    legPlans.set(a, p); return p;
  }
  function legendOf(e) { const m = def(e); return m && (m.legendaryActions || []).length ? { max: m.legendaryUses || 3, list: m.legendaryActions.map(a => legPlan(e, a)) } : null; }
  const legState = e => (e.leg && typeof e.leg === 'object' ? e.leg : (e.leg = { used: 0, once: {} }));
  const legCasts = new Map();
  // The spell of a Legendary Action: the level and DC it names, else those of the creature's Spellcasting; never a use per day.
  function legCast(e, p) {
    const m = def(e), k = p; if (legCasts.has(k)) return legCasts.get(k);
    const c = castingOf(e), sp = spellData(p.ref), listed = c && c.spells.find(s => sp && s.plan.name === sp.name);
    const R = window.SRDEngine && SRDEngine.rules;
    const dc = p.dc || (c && c.dc) || 8 + (m.pb || 2) + (R && R.mod ? Math.max(R.mod(m.abilities.int), R.mod(m.abilities.wis), R.mod(m.abilities.cha)) : 0);
    const plan = sp ? spellPlan(p.ref, p.level || (listed && listed.plan.level) || 0, dc, (c && c.toHit) || dc - 8, 0, /\bevil\b/i.test(m.alignment || '')) : null;
    if (plan) plan.tag = plan.tag.replace(', At Will', '');
    legCasts.set(k, plan); return plan;
  }
  const legAbility = (e, idx) => { const L = legendOf(e), p = L && L.list[idx]; return !p ? null : p.kind === 'save' ? p.ab : p.kind === 'use' ? abilities(e).find(a => a.name === p.ref) || null : p.kind === 'cast' ? legCast(e, p) : null; };
  const legWhy = (e, L, p) => {
    if (!S.combat.active) return 'only in a fight';
    if (String(curId()) === String(e.id)) return 'not on its own turn (right after another creature\'s turn)';
    const st = legState(e);
    if (st.used >= L.max) return 'no Legendary Actions left this round';
    if (p.once && st.once[p.name]) return 'already used this round';
    const r = enemyRestrictions(e); if (r.blocked.action) return r.blocked.action;
    return '';
  };
  const lrOf = e => { const m = def(e), t = m && (m.traits || []).find(x => /^Legendary Resistance/i.test(x.name)); return t ? { max: t.perDay || 3, used: parseInt((e.uses || {})['Legendary Resistance']) || 0 } : null; };
  function legendLine(e) {
    let h = ''; const L = legendOf(e), lr = lrOf(e);
    if (L && S.combat.active) { const left = L.max - legState(e).used; h += `<span class="${left ? 'ready' : 'spent'}" title="Legendary Actions left this round (they come back at the start of its turn)">⭐ Legendary ${left}/${L.max}</span>`; }
    if (lr) h += `<span class="${lr.used < lr.max ? 'ready' : 'spent'} bt-lr" title="Legendary Resistance: turns a failed save into a success. ${e.lrHold ? 'Held back: click to let it use them.' : 'Used on a failed save against a condition or other effect (not against plain damage). Click to hold them back.'}" onclick="event.stopPropagation();Monsters.toggleLR(${e.id})">🛡️ Resist ${lr.max - lr.used}/${lr.max}${e.lrHold ? ' (held)' : ''}</span>`;
    return h;
  }
  M.toggleLR = id => { const e = foe(id); if (!e) return; e.lrHold = !e.lrHold; saveData(); render(); };
  // A foe failed a save (js/spellcast.js, js/features-ui.js). Returns the log line when Legendary Resistance turns it into a success.
  // kind: 'effect' (a condition or other effect rides on it) or 'damage' (plain damage: it keeps its uses for worse).
  M.legendaryResist = (e, kind) => {
    try {
      const lr = lrOf(e); if (!lr || lr.used >= lr.max || e.lrHold || !live(e) || kind === 'damage') return '';
      e.uses = e.uses || {}; e.uses['Legendary Resistance'] = lr.used + 1;
      return `🛡️ ${e.name} uses **Legendary Resistance** (${lr.max - lr.used - 1} of ${lr.max} left): the save succeeds instead.`;
    } catch (x) { return ''; }
  };
  const legMoveFt = (e, p) => { const sp = window.Range && Range.foeSpeed ? Range.foeSpeed(e) : 30; return p.move === 'half' ? Math.floor(sp / 10) * 5 : p.move === 'full' ? sp : p.move || 0; };
  // One Legendary Action. mids: the hero (or the heroes in the area). True when it was spent.
  function legendary(e, idx, mids) {
    const L = legendOf(e), p = L && L.list[idx]; if (!p || !live(e)) return false;
    const why = legWhy(e, L, p); if (why) { logMsg(`🚫 ${e.name} can't use ${p.name}: ${why}.`); return false; }
    const st = legState(e), head = () => logMsg(`⭐ **${e.name}** uses a Legendary Action: **${p.name}** (${L.max - st.used - 1} of ${L.max} left this round).`);
    const done = () => { st.used++; if (p.once) st.once[p.name] = true; saveData(); render(); return true; };
    const list = (mids || []).map(id => memberById(id)).filter(Boolean);
    if (p.kind === 'attack') {
      const m = list[0]; if (!m) return false;
      const opts = p.attacks.map(n => (e.attacks || []).findIndex(a => a.name.toLowerCase() === n.toLowerCase())).filter(i => i >= 0);
      if (!opts.length) { head(); noteLine(e, p.name, [p.text]); return done(); }
      const reaches = i => !window.Range || !Range.foeInRange || Range.foeInRange(e, e.attacks[i], m.id);
      let ai = opts.find(reaches);
      if (ai === undefined && p.move && window.Range && Range.foeShift) { const fr = Range.foeReach(e.attacks[opts[0]]); if (Range.foeShift(e, m.id, fr.ranged ? fr.normal : fr.reach, legMoveFt(e, p), p.name)) ai = opts.find(reaches); }
      if (ai === undefined) { logMsg(`🚫 ${e.name} can't reach ${memberName(m)} with ${p.name}: ${distTo(e, m.id)} ft away.`); return false; }
      head(); enemyAttack(e.id, ai, m.id); return done();
    }
    if (p.kind === 'save' || p.kind === 'use' || p.kind === 'cast') {
      const ab = legAbility(e, idx);
      if (!ab) { head(); noteLine(e, p.name, [p.text]); return done(); }
      if (!stateOf(e, ab).ready) { logMsg(`🚫 ${e.name} can't use ${p.name}: ${stateOf(e, ab).why}.`); return false; }
      const ok = list.filter(m => inRange(e, ab, m.id)); if (!ok.length) { logMsg(`🚫 ${p.name}: nobody in range (${ab.range} ft).`); return false; }
      head(); if (!use(e, ab, (ab.area || ab.spellKind === 'darts' ? ok : ok.slice(0, ab.count || 1)).concat(ab.area ? alliesOf(mids) : []).map(m => m.id))) return false;
      if (p.kind === 'use' && /regains|and (?!uses)/i.test(p.text.replace(ab.name, ''))) noteLine(e, p.name, [p.text]);
      return done();
    }
    head(); noteLine(e, p.name, [p.text]); return done();
  }
  M.legendary = (id, idx, mids) => legendary(foe(id), idx, mids);
  // The DM clicks a Legendary Action on the card.
  M.legClick = (id, idx, sel) => {
    const e = foe(id), L = e && legendOf(e), p = L && L.list[idx]; if (!p) return;
    const why = legWhy(e, L, p); if (why) { logMsg(`🚫 ${e.name} can't use ${p.name}: ${why}.`); return; }
    const up = upMembers(); if (!up.length) return;
    const ab = legAbility(e, idx);
    if (ab && (ab.area || ab.count > 1) && (up.length > 1 || (ab.area && alliesNear(e, ab).length))) { M.picking = M.picking && M.picking.leg && M.picking.eid === e.id && M.picking.idx === idx ? null : { eid: e.id, idx, leg: true, ids: ab.area ? areaStart(e, ab, up) : choiceStart(e, ab, up, sel) }; render(); return; }
    const m = memberById(sel) && memberUp(memberById(sel)) ? memberById(sel) : up[0];
    M.picking = null; legendary(e, idx, ab && ab.area ? up.map(x => x.id) : [m.id]);
  };
  // On the card while it is someone else's turn (js/battle.js).
  M.legendaryHTML = (e, sel) => {
    const L = legendOf(e); if (!L || !S.combat.active || !live(e) || String(curId()) === String(e.id)) return '';
    const up = upMembers(); if (!up.length) return '';
    const st = legState(e);
    let html = `<span class="muted bt-leg-n" title="Legendary Actions left this round: one at a time, right after another creature's turn">⭐ ${L.max - st.used}/${L.max}</span>`;
    if (up.length > 1) html += `<select onchange="Battle.enemyTarget=this.value;Battle.render()">${up.map(m => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>→ ${esc(memberName(m))}</option>`).join('')}</select>`;
    html += L.list.map((p, i) => { const why = legWhy(e, L, p); return `<button class="mini-btn bt-abil bt-leg ${why ? 'blocked' : ''}" title="${esc(why ? `Can't use it: ${why}` : `Legendary Action. ${p.text}`)}" onclick="Monsters.legClick(${e.id}, ${i}, '${sel || ''}')">⭐ ${esc(p.name)}</button>`; }).join('');
    const pk = M.picking && M.picking.leg && M.picking.eid === e.id ? M.picking : null, ab = pk && legAbility(e, pk.idx);
    if (ab) html += pickRow(e, ab, pk);
    return `<div class="bt-eatk">${html}</div>`;
  };
  // An Auto legendary creature, right after the turn of hero `mid`: something it hasn't used this round first, else an attack.
  function autoLegendary(e, mid) {
    const L = legendOf(e); if (!L || !live(e)) return false;
    const st = legState(e); if (st.used >= L.max) return false;
    const up = upMembers(); if (!up.length) return false;
    const r = enemyRestrictions(e); const can = spare(up.filter(m => canAttackTarget(r, m.id))); if (!can.length) return false;
    const pref = can.find(m => m.id === mid) || can.slice().sort((a, b) => distTo(e, a.id) - distTo(e, b.id))[0];
    st.seen = st.seen || {};
    const order = L.list.map((p, i) => ({ p, i })).filter(x => !legWhy(e, L, x.p) && x.p.kind !== 'text')
      .sort((a, b) => ((st.seen[a.p.name] ? 1 : 0) - (st.seen[b.p.name] ? 1 : 0)) || ((a.p.kind === 'attack' ? 1 : 0) - (b.p.kind === 'attack' ? 1 : 0)));
    for (const x of order) {
      const ab = legAbility(e, x.i);
      if (x.p.kind !== 'attack') { if (!ab || !ab.auto || !stateOf(e, ab).ready) continue; const t = pick(e, ab, can, pref.id, r); if (!t.length) continue; if (ab.spellKind === 'attack' && t.some(m => distTo(e, m.id) <= 5)) continue; if (legendary(e, x.i, idsOf(t))) { st.seen[x.p.name] = true; return true; } continue; }
      const opts = x.p.attacks.map(n => (e.attacks || []).findIndex(a => a.name.toLowerCase() === n.toLowerCase())).filter(i => i >= 0); if (!opts.length) continue;
      const reach = m => opts.some(i => !window.Range || !Range.foeInRange || Range.foeInRange(e, e.attacks[i], m.id));
      const t = reach(pref) ? pref : can.find(reach) || (x.p.move ? pref : null); if (!t) continue;
      if (!reach(t) && distTo(e, t.id) - 5 > legMoveFt(e, x.p)) continue;
      if (legendary(e, x.i, [t.id])) { st.seen[x.p.name] = true; return true; }
    }
    return false;
  }
  M.autoLegendary = (id, mid) => autoLegendary(foe(id), mid);

  // ------------------------------------------------------------------
  // TRAITS
  // ------------------------------------------------------------------
  const traitSets = new Map();
  function traitsOf(e) {
    const m = def(e); if (!m) return null;
    if (traitSets.has(m)) return traitSets.get(m);
    const T = { pack: false, magicRes: false, regen: null, auras: [], starts: [], death: null, sun: null, bloodied: null, absorb: [], other: [] };
    (m.traits || []).forEach(t => {
      const x = t.text || ''; let mm;
      if (/^Pack Tactics/i.test(t.name)) T.pack = true;
      else if (/^Magic Resistance/i.test(t.name)) T.magicRes = true;
      else if (/^Legendary Resistance/i.test(t.name)) { /* its own chip */ }
      else if ((mm = /regains (\d+) Hit Points at the start of each of its turns/i.exec(x))) T.regen = { name: t.name, hp: +mm[1], weak: (/takes ([A-Z][a-z]+(?: or [A-Z][a-z]+)*) damage, this trait doesn't function/.exec(x) || [])[1] || '' };
      else if ((mm = /At the end of each of [^,]*turns, each creature[^.]*?(\d+)-foot Emanation[^.]*?takes \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage/i.exec(x))) T.auras.push({ name: t.name, range: +mm[1], dice: mm[2].replace(/\s/g, ''), type: mm[3].toLowerCase(), needsAct: /unless[^.]*Incapacitated/i.test(x), choose: /each creature of [^.]*? choice/i.test(x) });
      else if (t.save && t.save.dc && /starts its turn/i.test(x) && /Failure:/.test(x) && !/rolls 1d8 to determine/.test(x)) T.starts.push({ name: t.name, ab: planOf(t, 'trait'), immune: /Success: The target is immune/i.test(x), needsAct: /doesn't have the Incapacitated/i.test(x) });
      else if (t.save && t.save.dc && /when it dies/i.test(x)) T.death = { name: t.name, ab: planOf(t, 'trait') };
      else if (/^Sunlight/i.test(t.name) && /Disadvantage/i.test(x)) T.sun = { name: t.name, dmg: +((/takes (\d+) Radiant damage if it starts its turn in sunlight/i.exec(x) || [])[1] || 0) };
      else if ((mm = /(?:While Bloodied, [^.]*has Advantage on (melee )?attack rolls|has Advantage on (melee )?attack rolls while it is Bloodied)/i.exec(x))) T.bloodied = { name: t.name, melee: !!(mm[1] || mm[2]), saves: /attack rolls and saving throws/i.test(x) };
      // batch 11 (js/montraits.js applies most of these)
      else if (/^Undead Fortitude/i.test(t.name) && (mm = /DC (\d+) plus the damage taken/i.exec(x))) T.fort = { name: t.name, dc: +mm[1], radiant: /Radiant/.test(x), crit: /Critical Hit/i.test(x) };
      else if ((mm = /Whenever [^.]*is subjected to ([A-Z][a-z]+) damage, (it takes no damage and instead |it )?regains a number of Hit Points equal to the \1 damage dealt/i.exec(x))) T.absorb.push({ name: t.name, type: mm[1].toLowerCase() });
      else if (/doesn't provoke an Opportunity Attack when it (?:flies|moves) out of an enemy's reach/i.test(x)) T.noOA = { name: t.name, fly: /flies/i.test(x) };
      else if ((mm = /While in an? (\d+)-foot Emanation originating from [^,]*, the [\w -]+? and its allies have Advantage on attack rolls and saving throws/i.exec(x))) T.authority = { name: t.name, range: +mm[1] };
      else if (/starts its turn Bloodied, roll 1d6\. On a 6, [^.]*goes berserk/i.test(x)) T.berserk = { name: t.name };
      else if ((mm = /A creature that hits [^.]*with a melee attack roll takes \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage/i.exec(x))) T.corrosive = { name: t.name, dice: mm[1].replace(/\s/g, ''), type: mm[2].toLowerCase(), text: x };
      else if ((mm = /At the start of each of its turns, [^.]*deals \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage to any creature it is grappling or any creature grappling it/i.exec(x))) T.barbed = { name: t.name, dice: mm[1].replace(/\s/g, ''), type: mm[2].toLowerCase() };
      else T.other.push(t);
    });
    // reactions that work like a trait: a save when a hero starts its turn nearby (Unnerving Gaze)
    (m.reactions || []).forEach(t => {
      const x = t.text || ''; let mm;
      if (t.save && t.save.dc && (mm = /starts its turn within (\d+) feet of/i.exec(x)) && /Failure:/.test(x)) T.starts.push({ name: t.name, ab: Object.assign({}, planOf(t, 'trait'), { range: +mm[1] }), immune: /Success: The target is immune/i.test(x), needsAct: true, rx: true });
      else if (/splits into two new/i.test(x) && (mm = /subjected to ([A-Z][a-z]+(?: or [A-Z][a-z]+)*) damage/i.exec(x))) T.split = { name: t.name, types: mm[1].toLowerCase().split(' or '), hp: +((/has (\d+)\+ Hit Points/i.exec(x) || [])[1] || 10) };
      else if (/reduces the damage it takes from the attack by \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\)/i.test(x) && /hit by a ranged attack roll/i.test(x)) T.deflect = { name: t.name, dice: /reduces the damage it takes from the attack by \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\)/i.exec(x)[1].replace(/\s/g, ''), recharge: t.recharge || 0, ab: t.save && t.save.dc ? Object.assign({}, planOf(t, 'trait'), { recharge: 0, perDay: 0 }) : null };   // the reaction's own Recharge is kept here, not on the save
      else if (/swap places, and the ally becomes the target of the attack instead/i.test(x)) T.redirect = { name: t.name };
      else if (/Response: The [\w -]+? adds (\d+) to the roll/i.test(x) && (mm = /another creature within (\d+) feet makes an ability check or a saving throw/i.exec(x))) T.burst = { name: t.name, range: +mm[1], add: +/adds (\d+) to the roll/i.exec(x)[1], perDay: t.perDay || 0 };
    });
    traitSets.set(m, T); return T;
  }
  M.traitsOf = e => { try { return traitsOf(e); } catch (x) { return null; } };
  const incapFoe = x => INCAP.some(k => isOn((x.conditions || {})[k]));
  // The Advantage an attack's own line gives, as a reason for the log ('' when none, or when its condition doesn't hold now). f.holds() /
  // f.hurt(): the attacker has its target Grappled / the target is below its full Hit Points. For a foe (M.attackMods) and for an ally in
  // that stat block (js/wildshape.js attackAdv).
  M.lineAdv = (name, text, f) => {
    const w = /Attack Roll:[^.]*?\(with Advantage ([^)]*)\)/i.exec(text || ''); if (!w) return '';
    const att = /^if (?:it|the [\w -]+?) is attached to the target/i.test(w[1]);      // a Carrion Stalker's Stinger (rhw)
    return (/^if the target is Grappled by the /i.test(w[1]) ? f.holds()
      : /^if the target doesn't have all its Hit Points/i.test(w[1]) ? f.hurt()
      : att ? !!f.att && f.att()
      : /^during the first round of each combat/i.test(w[1]) && S.combat.active && S.combat.round === 1) ? `${name}: ${/^if the target is G/i.test(w[1]) ? 'it holds its target' : att ? 'it is attached to the target' : /^if/i.test(w[1]) ? 'the target is hurt' : 'the first round'}` : '';
  };
  // Extra Advantage / Disadvantage for a foe's attack roll on hero `mid` (combat.js enemyAttack, the odds on the card).
  M.attackMods = (e, a, mid) => {
    const out = { adv: [], dis: [] };
    try {
      if (a && a.lunge && a.lunge.adv) out.adv.push(a.lunge.adv);
      // "Melee Attack Roll: +5 (with Advantage if the target is Grappled by the mimic)", "(... if the target doesn't have all its Hit
      // Points)" (a Swarm of Piranhas), "(... during the first round of each combat)" (a Doppelganger): the attack's own line
      const hero = P.members.find(x => String(x.id) === String(mid || P.activeId)), at = hero && attOf(condsOf(hero), e.id);
      const onHero = () => !!at;      // e is attached to that hero
      const why = M.lineAdv(a && a.name, (actionOf(e, a) || {}).text, { holds: () => !!hero && needsMet(e, { needs: { by: ['grappled'] } }, hero), hurt: () => { const hh = hero ? memberHP(hero) : null; return !!hh && hh.hp < hh.max; }, att: () => onHero() });
      if (why) out.adv.push(why);
      if (onHero() && at.mon && at.mon.adv) out.adv.push(`${e.name} is attached`);      // a Darkmantle
      const T = traitsOf(e); if (!T) return out;
      if (T.pack && S.enemies.some(x => x !== e && live(x) && !incapFoe(x) && distTo(x, mid) <= 5)) out.adv.push('Pack Tactics');
      if (T.bloodied && e.hp * 2 <= e.maxHp && (!T.bloodied.melee || !/^ranged$/i.test((a && a.kind) || ''))) out.adv.push(T.bloodied.name);
      const lead = authorityOver(e); if (lead) out.adv.push(lead);
      if (T.sun && e.sun) out.dis.push(`${T.sun.name}: in sunlight`);
    } catch (x) {}
    return out;
  };
  // Two foes apart, in feet: the grid map when both tokens are on it; null when the app can't tell (no map).
  const foeGap = (a, b) => { try { if (a === b) return 0; if (window.BattleMap && BattleMap.active() && BattleMap.placed(a) && BattleMap.placed(b)) { const d = BattleMap.between(a, b); return isFinite(d) ? d : null; } } catch (x) {} return null; };
  const foesWithin = (e, ft) => S.enemies.filter(x => { const d = x !== e && live(x) ? foeGap(e, x) : null; return d !== null && d <= ft; });
  // Aura of Authority (Hobgoblin Captain): it and its allies inside the Emanation have Advantage on attack rolls and saves.
  // Without the map the app can't measure between two foes: the aura counts for every ally in the fight.
  function authorityOver(e) {
    for (const x of S.enemies) {
      if (!live(x) || incapFoe(x)) continue; const T = traitsOf(x); if (!T || !T.authority) continue;
      const d = foeGap(x, e); if (d === null || d <= T.authority.range) return `${T.authority.name} (${x === e ? 'its own' : x.name})`;
    }
    return '';
  }
  // Advantage on a foe's saving throw from its traits: Bloodied Frenzy, Aura of Authority (js/spellcast.js enemySave).
  M.saveAdv = e => {
    const out = [];
    try { const T = traitsOf(e); if (T && T.bloodied && T.bloodied.saves && e.hp * 2 <= e.maxHp) out.push(T.bloodied.name); const lead = authorityOver(e); if (lead) out.push(lead); } catch (x) {}
    return out;
  };
  // Burst of Ingenuity (Sphinx of Wonder): its Reaction adds 2 to its own or a nearby creature's failed save when that makes it.
  M.burst = (e, short) => {
    try {
      if (!S.combat.active || !(short > 0)) return '';
      for (const x of S.enemies) {
        if (!live(x) || x.reacted || incapFoe(x)) continue; const T = traitsOf(x), b = T && T.burst; if (!b || short > b.add) continue;
        const d = foeGap(x, e); if (d !== null && d > b.range) continue;
        const used = parseInt((x.uses || {})[b.name]) || 0; if (b.perDay && used >= b.perDay) continue;
        x.uses = x.uses || {}; x.uses[b.name] = used + 1; x.reacted = true;
        return `↩️ ${x.name} uses its Reaction, **${b.name}**${b.perDay ? ` (${b.perDay - used - 1} of ${b.perDay} left today)` : ''}: +${b.add}, the save succeeds.`;
      }
    } catch (x) { console.error('Monsters.burst', x); }
    return '';
  };
  // Flyby, Agile: leaving a hero's reach provokes no Opportunity Attack (js/reactions.js).
  // shortcut: Flyby counts whenever the creature has a Fly Speed, since the app doesn't track who is airborne.
  M.noOA = e => { try { const T = traitsOf(e); if (!T || !T.noOA) return ''; if (T.noOA.fly && !/fly/i.test(JSON.stringify((def(e) || {}).speed || ''))) return ''; return T.noOA.name; } catch (x) { return ''; } };
  // Advantage on a save against a spell (js/spellcast.js).
  M.magicResistance = e => { try { const T = traitsOf(e); return !!(T && T.magicRes); } catch (x) { return false; } };
  // A foe at 0 HP that only dies if it starts its turn at 0 HP and doesn't regenerate (a Troll): it keeps its turn (js/combat.js nextTurn)
  M.regenHold = e => { try { if (!e || e.hp > 0 || e.regenDead || e.gone || e.fled) return false; const T = traitsOf(e); return !!(T && T.regen && /dies only if it starts its turn with 0 Hit Points/i.test((((def(e) || {}).traits || []).find(t => t.name === T.regen.name) || {}).text || '')); } catch (x) { return false; } };
  // Damage of the type that stops its Regeneration (a Troll's Acid or Fire): no regeneration on its next turn. byType: 'fire' or { fire: 6 }
  M.regenHit = (e, byType) => {
    try {
      const T = traitsOf(e); if (!T || !T.regen || !T.regen.weak || e.noRegen) return '';
      const types = typeof byType === 'string' ? [byType] : Object.keys(byType || {}).filter(k => byType[k] > 0), weak = T.regen.weak.toLowerCase().split(' or ');
      const hit = types.map(t => String(t).toLowerCase()).find(t => weak.includes(t)); if (!hit) return '';
      e.noRegen = true; return ` 🚫 ${cap(hit)} damage: ${e.name} doesn't regenerate on its next turn.`;
    } catch (x) { return ''; }
  };
  M.toggleTrait = (id, k) => { const e = foe(id); if (!e) return; e[k] = !e[k]; saveData(); render(); };
  function traitLine(e) {
    const T = traitsOf(e); if (!T) return '';
    let h = '';
    const tog = (k, on, off, tip) => `<span class="bt-lr ${e[k] ? 'spent' : 'ready'}" title="${esc(tip)}" role="button" tabindex="0" aria-pressed="${!!e[k]}" onclick="event.stopPropagation();Monsters.toggleTrait(${e.id}, '${k}')">${e[k] ? on : off}</span>`;
    if (T.regen) h += tog('noRegen', `🚫 No regeneration next turn`, `💚 Regenerates ${T.regen.hp}`, `${T.regen.name}: regains ${T.regen.hp} Hit Points at the start of its turn.${T.regen.weak ? ` Click when it has taken ${T.regen.weak} damage: it then doesn't regenerate on its next turn.` : ' Click to stop it for its next turn.'}`);
    if (T.sun) h += tog('sun', '☀️ In sunlight', '🌙 Out of the sun', `${T.sun.name}: in sunlight it has Disadvantage on attack rolls${T.sun.dmg ? ` and takes ${T.sun.dmg} Radiant damage at the start of its turn` : ''}. Click to put it in or out of sunlight.`);
    const z = e.conc && e.conc.zone;
    if (z && !z.radius) z.inside.forEach(mid => { const mm = memberById(mid), x = !mm && foe(mid), nm = mm ? memberName(mm) : live(x) ? x.name : ''; if (nm) h += `<span class="bt-lr ready" role="button" tabindex="0" title="${esc(`${nm} is in ${e.name}'s ${e.conc.spell}: its damage again at the end of each of their turns. Click when they leave it.`)}" onclick="event.stopPropagation();Monsters.leaveZone(${e.id}, '${esc(String(mid))}')">🌀 ${esc(nm)} in ${esc(e.conc.spell)} ✕</span>`; });
    if (e.berserk) h += `<span class="bt-lr spent" title="${esc(`${T.berserk ? T.berserk.name : 'Berserk'}: it attacks the nearest creature on each of its turns until it is destroyed or back to full Hit Points.`)}">😡 Berserk</span>`;
    const auto = [T.pack && 'Pack Tactics', T.magicRes && 'Magic Resistance', T.bloodied && T.bloodied.name, ...T.auras.map(a => a.name), ...T.starts.map(a => a.name), T.death && T.death.name,
      T.fort && T.fort.name, ...T.absorb.map(a => a.name), T.noOA && T.noOA.name, T.authority && T.authority.name, T.berserk && T.berserk.name, T.corrosive && T.corrosive.name, T.barbed && T.barbed.name].filter(Boolean);
    const m = def(e), all = (m.traits || []).filter(t => !/^Legendary Resistance/i.test(t.name));
    if (all.length) h += `<span class="muted" title="${esc(all.map(t => `${t.name}${auto.includes(t.name) || (T.regen && T.regen.name === t.name) || (T.sun && T.sun.name === t.name) ? ' (applied by the app)' : ''}: ${t.text}`).join('\n\n'))}">📜 ${all.length} trait${all.length > 1 ? 's' : ''}</span>`;
    return h;
  }
  // Start of the creature's own turn: Regeneration, sunlight damage, Berserk, Barbed Hide, a Recharge reaction.
  function traitTurnStart(e) {
    if (M.regenHold(e)) {      // at 0 HP with Regeneration (a Troll): it regenerates, or it dies now
      const T0 = traitsOf(e);
      if (e.noRegen) { e.noRegen = false; e.regenDead = true; logMsg(`☠️ ${e.name} starts its turn at 0 HP and doesn't regenerate (${T0.regen.name} is off): it **dies**.`); try { M.onDeath(e); } catch (x) {} return; }
      e.hp = Math.min(e.maxHp, T0.regen.hp); logMsg(`💚 ${e.name} starts its turn at 0 HP and regenerates **${e.hp}** HP (${e.hp}/${e.maxHp}): it is back up.`);
    }
    const T = live(e) ? traitsOf(e) : null; if (!T) return;
    if (T.sun && T.sun.dmg && e.sun) { logMsg(`☀️ ${e.name} starts its turn in sunlight: ${damageEnemy(e, T.sun.dmg)} (took ${T.sun.dmg} radiant)`); if (!live(e)) return; }
    swallowTick(e);
    if (T.deflect && T.deflect.recharge && (e.uses || {})[T.deflect.name] === 'spent') { const d = die(6); if (d >= T.deflect.recharge) delete e.uses[T.deflect.name]; logMsg(`🎲 ${e.name}'s ${T.deflect.name} ${d >= T.deflect.recharge ? '**recharges**' : "doesn't recharge"} (rolled ${d}, needs ${T.deflect.recharge}+).`); }
    if (T.berserk && e.berserk && e.hp >= e.maxHp) { e.berserk = false; logMsg(`😌 ${e.name} is back to full Hit Points: no longer berserk.`); }
    else if (T.berserk && !e.berserk && e.hp * 2 <= e.maxHp) { const d = die(6); if (d === 6) e.berserk = true; logMsg(d === 6 ? `😡 ${e.name} starts its turn Bloodied: ${T.berserk.name} d6 = **6**, it **goes berserk** and attacks the nearest creature each turn.` : `🎲 ${e.name}'s ${T.berserk.name}: d6 = ${d}, not berserk (needs a 6).`); }
    if (T.barbed) {
      const near = P.members.filter(m => { const g = condsOf(m).grappled; return isOn(g) && typeof g === 'object' && String(g.source) === String(e.id); }).map(m => m.id);
      const held = (e.conditions || {}).grappled; if (held && typeof held === 'object' && held.pc && !near.includes(held.source) && memberById(held.source)) near.push(held.source);
      const back = P.activeId;
      near.forEach(id => { const m = memberById(id); if (!m || !memberUp(m)) return; if (m.id !== P.activeId) switchMember(m.id, true); const r = foeDice(T.barbed.dice);
        const inc = window.FX ? FX.incoming([{ amount: r.total, type: T.barbed.type }], { attack: false, source: e }) : null, take = inc ? inc.total : r.total;
        logMsg(`🌵 **${e.name}: ${T.barbed.name}**: ${r.text} = ${r.total} ${T.barbed.type} to ${memberName(m)}${take !== r.total ? ` (takes **${take}**${inc && inc.notes.length ? `: ${inc.notes.join('; ')}` : ''})` : ''}.`);
        if (take > 0) damagePlayer(take, `${e.name}'s ${T.barbed.name}`); });
      if (back !== P.activeId && memberById(back)) switchMember(back, true);
      if (near.length && window.FX) FX.flushAfter();
    }
    if (T.regen) {
      if (e.noRegen) { e.noRegen = false; logMsg(`🚫 ${e.name} doesn't regenerate this turn (${T.regen.name} is off).`); }
      else if (e.hp < e.maxHp) { const got = Math.min(T.regen.hp, e.maxHp - e.hp); e.hp += got; logMsg(`💚 ${e.name} regenerates **${got}** HP (${e.hp}/${e.maxHp}).${T.regen.weak ? ` *${T.regen.weak} damage stops this for a turn: click the 💚 chip on its card.*` : ''}`); }
    }
  }
  // End of its turn: a damage aura on every hero inside it, and on the map its own side unless it chooses.
  function auraDamage(e) {
    const T = live(e) ? traitsOf(e) : null; if (!T || !T.auras.length || !S.combat.active) return;
    const back = P.activeId;
    T.auras.forEach(a => {
      if (a.needsAct && incapFoe(e)) return;
      const inside = upMembers().filter(m => distTo(e, m.id) <= a.range), pals = a.choose ? [] : foesWithin(e, a.range); if (!inside.length && !pals.length) return;
      const roll = foeDice(a.dice);
      logMsg(`🔥 **${e.name}: ${a.name}** (${a.range}-ft aura, end of its turn): ${roll.text} = **${roll.total}** ${a.type}.`);
      inside.forEach(m => {
        if (m.id !== P.activeId) switchMember(m.id, true);
        const inc = window.FX ? FX.incoming([{ amount: roll.total, type: a.type }], { attack: false, source: e }) : null; const take = inc ? inc.total : roll.total;
        if (inc && (inc.notes.length || take !== roll.total)) logMsg(`*${inc.notes.join('; ') || 'features'}: ${memberName(m)} takes **${take}***`);
        if (take > 0) damagePlayer(take, `${e.name}'s ${a.name}`);
      });
      pals.forEach(x => logMsg(`💥 ${damageEnemyTyped(x, roll.total, a.type, { magical: true })}`));
    });
    if (back !== P.activeId && memberById(back)) switchMember(back, true);
    if (window.FX) FX.flushAfter();
  }
  // Start of a hero's turn inside an aura with a save (Stench, Fear Aura, Vile Appearance).
  function startOfTurnAuras(mid) {
    const m = memberById(mid); if (!m || !memberUp(m)) return;
    S.enemies.filter(live).forEach(e => {
      const T = traitsOf(e); if (!T) return;
      T.starts.forEach(s => {
        if (s.needsAct && incapFoe(e)) return;
        if (s.rx && (e.reacted || !S.combat.active || isOn(condsOf(m).blinded) || isOn((e.conditions || {}).invisible))) return;   // a reaction (Unnerving Gaze): one a round, and they must see each other
        if (!inRange(e, s.ab, mid)) return;
        const im = (e.immuneTo || {})[s.name] || []; if (im.includes(mid)) return;
        if (s.rx) { e.reacted = true; logMsg(`↩️ *${e.name} uses its Reaction: **${s.name}**.*`); }
        use(e, s.ab, [mid], { trait: true, onSave: (mm, ok) => { if (ok && s.immune) { e.immuneTo = e.immuneTo || {}; (e.immuneTo[s.name] = e.immuneTo[s.name] || []).push(mm.id); logMsg(`*${memberName(mm)} is immune to ${e.name}'s ${s.name} from now on.*`); } } });
      });
    });
  }
  // It dropped to 0 (combat.js damageEnemy): Death Burst, Death Throes. Rolled a moment later, once the blow that killed it is done.
  M.onDeath = e => {
    try {
      const T = traitsOf(e); if (!T || !T.death || e.burst) return;
      e.burst = true;
      setTimeout(() => {
        try {
          const back = P.activeId;
          const inside = upMembers().filter(m => inRange(e, T.death.ab, m.id)).concat(foesWithin(e, T.death.ab.range));
          if (!inside.length) { logMsg(`💥 ${e.name}: **${T.death.name}**, but nobody is within ${T.death.ab.range} ft.`); return; }
          use(e, T.death.ab, inside.map(m => m.id), { trait: true });
          if (back !== P.activeId && memberById(back)) switchMember(back, true);
          render();
        } catch (x) { console.error('Monsters.onDeath', x); }
      }, 0);
    } catch (x) { console.error('Monsters.onDeath', x); }
  };
  // A foe's Concentration: the save after damage, and its end when it becomes Incapacitated.
  M.concCheck = () => { try { S.enemies.forEach(e => { if (e.conc && (!live(e) || incapFoe(e))) endConc(e, !live(e) ? 'it is out of the fight' : cap(INCAP.find(k => isOn((e.conditions || {})[k])))); }); } catch (x) { console.error('Monsters.concCheck', x); } };
  const od = window.damageEnemy;
  if (typeof od === 'function') window.damageEnemy = function (e, amount) {
    const before = e ? parseInt(e.hp) || 0 : 0, res = od.apply(this, arguments);
    try { swallowHurt(e, before - (parseInt(e && e.hp) || 0)); } catch (x) { console.error('Monsters.swallow', x); }
    try { return res + concDamage(e, before - (parseInt(e && e.hp) || 0)); } catch (x) { console.error('Monsters.concDamage', x); return res; }
  };
  const oc = window.setEnemyCondition;
  if (typeof oc === 'function') window.setEnemyCondition = function (id, name, on) { const res = oc.apply(this, arguments); if (on) M.concCheck(); return res; };
})();
