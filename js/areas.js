// =====================================================================
// AREAS OF EFFECT on the grid map (PHB 2024 Rules Glossary "Area of Effect", Cone, Cube, Cylinder, Emanation, Line,
// Sphere; DMG 2024 chapter 2 "Areas of Effect" on a grid)
// ---------------------------------------------------------------------
// The shape and size come from the spell's text ("20-foot-radius Sphere", "15-foot Cone", "Line 100 feet long and 5
// feet wide"...). With the grid map on, arming such a spell in the Battle view lets you place its area on the map: the
// squares it covers light up as you move the pointer, and a click picks every creature inside, foes and party members
// alike (you too, if you stand in your own Fireball). Then press Cast in the banner, or click again to move it.
//   Sphere, Cylinder   centred on a grid intersection within the spell's range that you have a clear path to.
//   Cube               anywhere in range; "originating from you" (Thunderwave): against a side of your space.
//   Cone, Line         from a grid intersection on the edge of your space, in any direction (a Cone is as wide as it is
//                      far from its point of origin).
//   Emanation          the squares around your space out to its size; you are not in it.
// A square is in the area when at least half of it is covered (DMG). A creature is in it when any square of its space
// is, and a wall between the point of origin and a square (Total Cover) keeps that square out. Heights: a Sphere or a
// Cylinder reaches as high as its radius or height; the other shapes as far up or down as their size.
// Picking targets on the cards yourself still works; the Cast button then checks that they fit in one area (with the
// map on) and refuses when they don't. Party members in the area make their own saves: damage (half on a success,
// Evasion), and the spell's condition, which ends with your Concentration. An Auto companion places its area spells
// where they catch the most foes and none of the party. A foe's area hits its own side too (Areas.foeArea, js/monsters.js).
// A spell that spares the creatures of your choice (Spirit Guardians) picks only the foes inside.
// Cover for the saves (DMG 2024 grid rule): with the area placed, lines from its point of origin to the corners of a square of
// the creature's in the area; walls or other creatures blocking 1-2 lines give Half Cover (+2 Dexterity saves), 3 lines
// Three-Quarters Cover (+5) (Areas.coverIn, Terrain.pointCover). Foes and party members alike. Targets picked on the cards: the
// one point whose area holds them all where the foes have the least cover (Areas.originFor), as the caster would choose it. An
// Emanation and an Auto companion's cast keep the cover from the caster or the best point in range (js/terrain.js).
// Not covered: areas without the map, a Cylinder's or Sphere's height above the ground (the area starts on the
// ground), spells that create an area to come back to (Moonbeam, Spike Growth: you pick who it hits each time; Spirit
// Guardians also hits a foe that ends its turn within 15 feet: js/spellrules.js), and areas you can shape (Wall of Fire).
//   Areas.of(spell) -> { shape, size, width, height, self, range, label } | null, Areas.parse(text),
//   Areas.cells(shape, place), Areas.inside(shape, place), Areas.placeAt(shape, fx, fy), Areas.fits(spell, ids),
//   Areas.best(spell, foes), Areas.originFor(spell, ids), Areas.coverIn(spell, casterKey, key), Areas.foeArea(foe, ability, heroes, spare, prefId), Areas.withFoeOrigin(foe, ability, ids, fn), Areas.foeCover(foeKey, key), Areas.hitMember(id, info, dc, damage, spell), Areas.effectMember(id, info, dc, spell)
// =====================================================================
(function () {
  if (!window.Spells || !window.Battle || !window.BattleMap) return;
  const X = window.Areas = {};
  const B = window.Battle, SQ = 5;
  const n = v => parseInt(v) || 0;

  // ---------- the shape, from the spell's text ----------
  X.parse = text => {
    const t = String(text || '');
    let m;
    if ((m = /(\d+)-foot-radius(?:,\s*(\d+)-?foot[- ]?(?:high|tall))?\s+(Sphere|Cylinder)/i.exec(t))) return { shape: m[3].toLowerCase(), size: +m[1], height: m[2] ? +m[2] : null };
    if ((m = /Cylinder that is (\d+) feet tall with a (\d+)-foot radius/i.exec(t))) return { shape: 'cylinder', size: +m[2], height: +m[1] };
    if ((m = /(\d+)-foot-long,\s*(\d+)-foot-?wide Line/i.exec(t))) return { shape: 'line', size: +m[1], width: +m[2] };
    if ((m = /(\d+)-foot-wide,\s*(\d+)-foot-long Line/i.exec(t))) return { shape: 'line', size: +m[2], width: +m[1] };
    if ((m = /Line\b[^.]{0,40}?(\d+) feet long and (\d+) feet wide/i.exec(t))) return { shape: 'line', size: +m[1], width: +m[2] };
    if ((m = /(\d+)-foot (Cone|Cube|Emanation)/i.exec(t))) return { shape: m[2].toLowerCase(), size: +m[1] };
    return null;
  };
  const CHOOSE = /(creatures?|any number of creatures) of your choice|designate creatures to be unaffected|you can force that creature/i;   // the last: Conjure Woodland Beings
  const LABEL = { sphere: 'radius Sphere', cylinder: 'radius Cylinder', cone: 'Cone', cube: 'Cube', line: 'Line', emanation: 'Emanation' };
  const infoOf = s => (s && s.id && S.spells.includes(s) ? Spells.info(s) : s);
  // The area of a spell on the sheet (or its info), or null when the spell has none the app can place.
  X.of = s => {
    const i = infoOf(s); if (!i || !i.area) return null;
    { const fx = window.SpellFX && SpellFX.of(i); if (fx && !fx.area) return null; }      // spells with rules of their own (Darkness, Silence...), unless placed as areas (Spirit Guardians)
    if (Spells.targetKind(i) !== 'foes') return null;
    const rng = String(i.range || '');
    if (/^touch/i.test(rng)) return null;                              // Glyph of Warding, Symbol, Dragon's Breath: the area comes later
    const sh = X.parse(i.text); if (!sh) return null;
    const self = /^self/i.test(rng);
    if (self && sh.shape === 'sphere') sh.shape = 'emanation';         // a Sphere centred on you
    sh.self = self || sh.shape === 'emanation' || (sh.shape === 'cube' && /originating from you|from you/i.test(String(i.text)));
    const r = /(\d+)\s*(feet|foot)/i.exec(rng), mi = /(\d+)\s*mile/i.exec(rng);
    sh.range = sh.self ? 0 : r ? +r[1] : mi ? +mi[1] * 5280 : 0;
    sh.choose = CHOOSE.test(String(i.text));   // Spirit Guardians: your companions are spared
    sh.label = sh.shape === 'line' ? `${sh.size}-foot ${sh.width ? `by ${sh.width}-foot ` : ''}Line` : `${sh.size}-foot${sh.shape === 'sphere' || sh.shape === 'cylinder' ? '-' : ' '}${LABEL[sh.shape]}`;
    return sh;
  };

  // ---------- the map ----------
  const on = () => !!(BattleMap.on && BattleMap.on());
  const st = () => BattleMap.state();
  const I = () => BattleMap._;
  const tok = k => st().tokens[k];
  const casterKey = () => String(P.activeId);
  const blocked = (ax, ay, bx, by) => !!(window.Terrain && Terrain.lineBlocked && Terrain.lineBlocked(ax, ay, bx, by));
  // creatures on the map: { key, id, foe, x, y, s, z }
  function bodies() {
    const out = [];
    S.enemies.forEach(e => { if (!(e.hp > 0) || e.gone || e.fled) return; const k = 'e:' + e.id, p = tok(k); if (p) out.push({ key: k, id: e.id, foe: true, x: p.x, y: p.y, s: I().sizeOf(k), z: p.z || 0 }); });
    P.members.forEach(m => { const k = String(m.id), p = tok(k); if (p && !(typeof memberDead === 'function' && memberDead(m))) out.push({ key: k, id: m.id, foe: false, x: p.x, y: p.y, s: I().sizeOf(k), z: p.z || 0 }); });
    return out;
  }
  // The squares a placed area covers, as a Set of "x,y". place: { ox, oy, dir } (origin in squares; dir in radians) or
  // { cx, cy } (a Cube's corner), with the caster { x, y, s } for the shapes that start at the caster.
  const SAMPLES = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) SAMPLES.push([(i + 0.5) / 4, (j + 0.5) / 4]);
  // A test for one placement: in(x, y) says whether square x,y is in the area; box: the squares worth looking at.
  function tester(sh, pl) {
    const cur = st(), N = sh.size / SQ, c = pl.caster;
    const ok = (x, y) => x >= 0 && y >= 0 && x < cur.cols && y < cur.rows;
    if (sh.shape === 'cube') return { box: [pl.cx, pl.cy, pl.cx + N - 1, pl.cy + N - 1], in: (x, y) => ok(x, y) && x >= pl.cx && x < pl.cx + N && y >= pl.cy && y < pl.cy + N && !blocked(pl.ox, pl.oy, x + 0.5, y + 0.5) };
    if (sh.shape === 'emanation') { const mx = c.x + c.s / 2, my = c.y + c.s / 2;
      return { box: [c.x - N, c.y - N, c.x + c.s + N - 1, c.y + c.s + N - 1], in: (x, y) => ok(x, y) && x >= c.x - N && x < c.x + c.s + N && y >= c.y - N && y < c.y + c.s + N && !(x >= c.x && x < c.x + c.s && y >= c.y && y < c.y + c.s) && !blocked(mx, my, x + 0.5, y + 0.5) }; }
    let test, box;
    if (sh.shape === 'sphere' || sh.shape === 'cylinder') {
      const r2 = N * N; test = (px, py) => (px - pl.ox) * (px - pl.ox) + (py - pl.oy) * (py - pl.oy) <= r2 + 1e-9;
      box = [Math.floor(pl.ox - N), Math.floor(pl.oy - N), Math.ceil(pl.ox + N), Math.ceil(pl.oy + N)];
    } else {
      const ux = Math.cos(pl.dir), uy = Math.sin(pl.dir), half = sh.shape === 'line' ? (sh.width || SQ) / SQ / 2 : null;
      test = (px, py) => { const vx = px - pl.ox, vy = py - pl.oy, t = vx * ux + vy * uy; if (t < 0 || t > N + 1e-9) return false; const d = Math.abs(vx * uy - vy * ux); return d <= (half === null ? t / 2 : half) + 1e-9; };
      const ex = pl.ox + ux * N, ey = pl.oy + uy * N, w = half === null ? N / 2 : half;
      box = [Math.floor(Math.min(pl.ox, ex) - w - 1), Math.floor(Math.min(pl.oy, ey) - w - 1), Math.ceil(Math.max(pl.ox, ex) + w + 1), Math.ceil(Math.max(pl.oy, ey) + w + 1)];
    }
    const own = (x, y) => c && pl.dir !== undefined && x >= c.x && x < c.x + c.s && y >= c.y && y < c.y + c.s;   // a Cone's or Line's origin isn't in it: not the caster's own space
    return { box, in: (x, y) => { if (!ok(x, y) || own(x, y)) return false; let k = 0; for (let q = 0; q < 16 && k < 8 && k + 16 - q >= 8; q++) if (test(x + SAMPLES[q][0], y + SAMPLES[q][1])) k++; return k >= 8 && !blocked(pl.ox, pl.oy, x + 0.5, y + 0.5); } };
  }
  X.cells = (sh, pl) => {
    const out = new Set(), T0 = tester(sh, pl), [x0, y0, x1, y1] = T0.box;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (T0.in(x, y)) out.add(x + ',' + y);
    return out;
  };
  // Is this creature in a placed area: a square of its space in it (and within the area's height)?
  function bodyIn(sh, pl, b, T0) {
    if (sh.self && (b.key === pl.casterKey || (window.Mounts && Mounts.pair(b.key, pl.casterKey)))) return false;   // the caster (and its mount or rider) isn't in its own Cone, Line or Emanation
    const cz = pl.caster ? pl.caster.z || 0 : 0, high = sh.shape === 'sphere' ? sh.size : sh.shape === 'cylinder' ? (sh.height || sh.size) : null;
    if (high !== null ? b.z > high : Math.abs(b.z - cz) > sh.size) return false;
    const [x0, y0, x1, y1] = T0.box;
    for (let j = 0; j < b.s; j++) for (let i = 0; i < b.s; i++) { const x = b.x + i, y = b.y + j; if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && T0.in(x, y)) return true; }
    return false;
  }
  // Who is in a placed area.
  X.inside = (sh, pl) => { const T0 = tester(sh, pl); return bodies().filter(b => bodyIn(sh, pl, b, T0)); };
  function casterBox(k = casterKey()) { const p = tok(k); return p ? { x: p.x, y: p.y, s: I().sizeOf(k), z: p.z || 0 } : null; }
  // In range: the nearest point of the area's origin (or a Cube) to the caster's space, and a clear path to it.
  function reachable(sh, pl, c) {
    if (sh.self) return true;
    const gapTo = (px, py) => Math.max(0, c.x - px, px - (c.x + c.s), c.y - py, py - (c.y + c.s));
    let gap, tx, ty;
    if (sh.shape === 'cube') { const N = sh.size / SQ; gap = Math.max(0, c.x - (pl.cx + N), pl.cx - (c.x + c.s), c.y - (pl.cy + N), pl.cy - (c.y + c.s)); tx = pl.cx + N / 2; ty = pl.cy + N / 2; }
    else { gap = gapTo(pl.ox, pl.oy); tx = pl.ox; ty = pl.oy; }
    if (Math.ceil(gap - 1e-9) * SQ > sh.range) return false;
    const from = [[c.x + 0.1, c.y + 0.1], [c.x + c.s - 0.1, c.y + 0.1], [c.x + 0.1, c.y + c.s - 0.1], [c.x + c.s - 0.1, c.y + c.s - 0.1]];
    return from.some(f => !blocked(f[0], f[1], tx, ty));
  }
  // Intersections on the edge of the caster's space (where a Cone or a Line starts).
  function edgePoints(c) { const out = []; for (let i = 0; i <= c.s; i++) { out.push([c.x + i, c.y], [c.x + i, c.y + c.s]); if (i > 0 && i < c.s) out.push([c.x, c.y + i], [c.x + c.s, c.y + i]); } return out; }
  // Cubes against a side of the caster's space.
  function sideCubes(c, N) { const out = []; for (let cy = c.y - N; cy <= c.y + c.s; cy++) for (let cx = c.x - N; cx <= c.x + c.s; cx++) {
    const overlap = cx < c.x + c.s && cx + N > c.x && cy < c.y + c.s && cy + N > c.y; if (overlap) continue;
    const touch = cx <= c.x + c.s && cx + N >= c.x && cy <= c.y + c.s && cy + N >= c.y; if (touch) out.push({ cx, cy }); } return out; }
  // The placement for a pointer at fx, fy (in squares, fractions allowed).
  X.placeAt = (sh, fx, fy) => {
    const c = casterBox(); if (!c) return null;
    const base = { caster: c, casterKey: casterKey() };
    const N = sh.size / SQ;
    if (sh.shape === 'emanation') return base;
    if (sh.shape === 'sphere' || sh.shape === 'cylinder') return Object.assign(base, { ox: Math.round(fx), oy: Math.round(fy) });
    if (sh.shape === 'cube' && !sh.self) { const cx = Math.round(fx - N / 2), cy = Math.round(fy - N / 2); return Object.assign(base, { cx, cy, ox: cx + N / 2, oy: cy + N / 2 }); }
    if (sh.shape === 'cube') {
      let best = null; sideCubes(c, N).forEach(q => { const d = (q.cx + N / 2 - fx) ** 2 + (q.cy + N / 2 - fy) ** 2; if (!best || d < best.d) best = Object.assign({ d }, q); });
      return Object.assign(base, { cx: best.cx, cy: best.cy, ox: c.x + c.s / 2, oy: c.y + c.s / 2 });
    }
    // Cone, Line: the edge intersection closest to the pointer's direction, aimed at the pointer
    const mx = c.x + c.s / 2, my = c.y + c.s / 2;
    let best = null; edgePoints(c).forEach(([px, py]) => { const d = (px - fx) ** 2 + (py - fy) ** 2; if (!best || d < best.d) best = { px, py, d }; });
    let dir = Math.atan2(fy - best.py, fx - best.px); if ((fx - best.px) ** 2 + (fy - best.py) ** 2 < 0.04) dir = Math.atan2(fy - my, fx - mx);
    return Object.assign(base, { ox: best.px, oy: best.py, dir });
  };
  // Every placement worth trying for a set of creatures: in range, near them.
  function placements(sh, c, near, key = casterKey()) {
    const out = [], base = { caster: c, casterKey: key }, N = sh.size / SQ;
    if (sh.shape === 'emanation') return [base];
    if (sh.shape === 'cube' && sh.self) return sideCubes(c, N).map(q => Object.assign({}, base, q, { ox: c.x + c.s / 2, oy: c.y + c.s / 2 }));
    if (sh.shape === 'cone' || sh.shape === 'line') {
      const dirs = []; for (let a = 0; a < 360; a += 3) dirs.push(a * Math.PI / 180);
      edgePoints(c).forEach(([px, py]) => { const ds = dirs.slice(); near.forEach(b => { for (let j = 0; j < b.s; j++) for (let i = 0; i < b.s; i++) ds.push(Math.atan2(b.y + j + 0.5 - py, b.x + i + 0.5 - px)); });
        ds.forEach(dir => out.push(Object.assign({}, base, { ox: px, oy: py, dir }))); });
      return out;
    }
    // Sphere, Cylinder, Cube at a point: around the creatures
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; near.forEach(b => { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.s); y1 = Math.max(y1, b.y + b.s); });
    if (!near.length) return out;
    const pad = Math.ceil(N);
    for (let y = y0 - pad; y <= y1 + pad; y++) for (let x = x0 - pad; x <= x1 + pad; x++) {
      const pl = sh.shape === 'cube' ? Object.assign({}, base, { cx: x, cy: y, ox: x + N / 2, oy: y + N / 2 }) : Object.assign({}, base, { ox: x, oy: y });
      if (reachable(sh, pl, c)) out.push(pl);
    }
    return out;
  }
  X.reachable = (sh, pl) => { const c = casterBox(); return !!c && reachable(sh, pl, c); };
  const keyOfId = id => (isMemberId(String(id)) ? String(id) : 'e:' + id);
  // Do these creatures (ids) fit in one area of the spell? { ok, place, inside } or { ok: false }. null: nothing to check.
  X.fits = (s, ids) => {
    const sh = X.of(s), c = on() ? casterBox() : null; if (!sh || !c) return null;
    const all = bodies(), want = ids.map(keyOfId), near = all.filter(b => want.includes(b.key));
    if (near.length < want.length) return null;                        // someone isn't on the map: nothing to check
    for (const pl of placements(sh, c, near)) { const T0 = tester(sh, pl); if (near.every(b => bodyIn(sh, pl, b, T0))) return { ok: true, place: pl, inside: all.filter(b => bodyIn(sh, pl, b, T0)) }; }
    return { ok: false };
  };
  // Targets picked on the cards: one point of origin for all of them, the one where the foes among them have the least cover (the
  // caster chooses the point). A placement, or null (an Emanation, someone off the map, no area holds them all).
  const DEGN = { '': 0, half: 1, 'three-quarters': 2, total: 3 };
  X.originFor = (s, ids) => {
    const sh = X.of(s), c = on() ? casterBox() : null; if (!sh || !c || sh.shape === 'emanation' || !ids || !ids.length) return null;
    const want = ids.map(keyOfId), near = bodies().filter(b => want.includes(b.key)); if (near.length < want.length) return null;
    let best = null, top = Infinity;
    for (const pl of placements(sh, c, near)) {
      const T0 = tester(sh, pl); if (!near.every(b => bodyIn(sh, pl, b, T0))) continue;
      const n = near.filter(b => b.foe).reduce((t, b) => t + (DEGN[Terrain.pointCover(pl.ox, pl.oy, b.key, (x, y) => T0.in(x, y)) || ''] || 0), 0);
      if (n < top) { top = n; best = pl; if (!n) break; }
    }
    return best;
  };
  // The placement that catches the most of these foes and no party member (an Auto companion's cast). Returns the foes, or null.
  X.best = (s, foes) => {
    const sh = X.of(s), c = on() ? casterBox() : null; if (!sh || !c) return null;
    const ids = foes.map(e => 'e:' + e.id), all = bodies(), near = all.filter(b => ids.includes(b.key)), pals = all.filter(b => !b.foe);
    let best = null;
    for (const pl of placements(sh, c, near)) {
      const T0 = tester(sh, pl); if (pals.some(b => bodyIn(sh, pl, b, T0))) continue;
      const got = near.filter(b => bodyIn(sh, pl, b, T0)); if (!best || got.length > best.length) best = got;
    }
    return best ? best.map(b => S.enemies.find(e => 'e:' + e.id === b.key)).filter(Boolean) : [];
  };
  // Does this foe's area leave foe x (its own side) alone: "each enemy", creatures of its choice, or a kind the text leaves out?
  X.sparesFoe = (ab, x) => {
    const who = String(ab.who || ''), type = String((Monsters.def(x) || {}).type || '');
    return (ab.spell && CHOOSE.test(ab.text)) || /each enemy/i.test(who) || (/isn't an Undead/i.test(who) && /undead/i.test(type)) || (/each Humanoid and Giant/i.test(who) && !/humanoid|giant/i.test(type)) || (/demons succeed/i.test(who) && /demon/i.test(type));
  };
  // A foe's area (a breath weapon, a Fireball; ab: its plan in js/monsters.js): the heroes of `want` in the placement that catches
  // the most of them over its own allies (a tie: more heroes, then with prefId), nobody of `spare` and not itself. The list's .allies: the
  // foes caught with them. It won't catch more allies than heroes, unless `any` (by hand). null: its text has no shape the app can place.
  // Off the map nobody has a place next to another: a hero for every 10 ft of a Cone, 30 ft of a Line and 5 ft of a Sphere's radius,
  // a Cylinder's or a Cube's side (rounded down, at least one); an Emanation catches everyone at its distance.
  X.foeArea = (e, ab, want, spare, prefId, any) => {
    const sh = X.parse(ab.spell ? ab.text : ab.who); if (!sh) return null;
    if (CHOOSE.test(ab.text)) spare = [];
    const key = 'e:' + e.id, c = on() ? casterBox(key) : null, all = c ? bodies() : [], of = list => all.filter(b => list.some(m => String(m.id) === b.key));
    const near = of(want), keep = of(spare);
    if (!c || near.length < want.length) {
      if (sh.shape === 'emanation') return spare.length ? [] : want;
      return want.slice().sort((a, b) => (b.id === prefId) - (a.id === prefId)).slice(0, Math.max(1, Math.floor(sh.size / ({ cone: 10, line: 30 }[sh.shape] || 5))));
    }
    sh.self = ['cone', 'line', 'emanation'].includes(sh.shape) || (sh.shape === 'cube' && /originating from you/i.test(ab.text));
    sh.range = sh.self ? 0 : ab.range - (sh.shape === 'cube' ? 0 : sh.size);      // the plan's range has the radius added
    const self = all.find(b => b.key === key), side = all.filter(b => b.foe && b !== self).map(b => ({ b, x: S.enemies.find(x => 'e:' + x.id === b.key) })).filter(o => !X.sparesFoe(ab, o.x));
    let best = [], pals = [], top = -Infinity;
    for (const pl of placements(sh, c, near, key)) {
      const T0 = tester(sh, pl), got = near.filter(b => bodyIn(sh, pl, b, T0)); if (!got.length) continue;
      let n = got.length * 102 + (got.some(b => b.key === String(prefId)) ? 1 : 0); if (n <= top) continue;
      const hit = side.filter(o => bodyIn(sh, pl, o.b, T0)); n -= hit.length * 100;
      if (n > top && (any || hit.length <= got.length) && !keep.some(b => bodyIn(sh, pl, b, T0)) && !(self && bodyIn(sh, pl, self, T0))) { best = got; pals = hit; top = n; }
    }
    return Object.assign(want.filter(m => best.some(b => b.key === String(m.id))), { allies: pals.map(o => o.x) });
  };

  // A foe's area being resolved (js/monsters.js use): its point of origin, for the cover the creatures it caught get (the DMG 2024
  // grid rule, as for the party's areas). The foe chooses the point: of the placements that hold all of them and nobody else, the one
  // where the heroes among them have the least cover. Not found (off the map, someone not on it, an Emanation around the foe): the
  // cover is taken from the foe, as before.
  let foeCast = null;
  function foeOrigin(e, ab, ids) {
    const sh = X.parse(ab.spell ? ab.text : ab.who); if (!sh || !on() || !ids.length) return null;
    const key = 'e:' + e.id, c = casterBox(key); if (!c) return null;
    sh.self = ['cone', 'line', 'emanation'].includes(sh.shape) || (sh.shape === 'cube' && /originating from you/i.test(ab.text));
    if (sh.shape === 'emanation') return null;
    sh.range = sh.self ? 0 : ab.range - (sh.shape === 'cube' ? 0 : sh.size);      // as in foeArea: the plan's range has the radius added
    const want = ids.map(keyOfId), all = bodies(), near = all.filter(b => want.includes(b.key)); if (near.length < want.length) return null;
    let best = null, top = Infinity;
    for (const pl of placements(sh, c, near, key)) {
      if (pl.ox === undefined) continue;
      const T0 = tester(sh, pl); if (!near.every(b => bodyIn(sh, pl, b, T0))) continue;
      const n = all.filter(b => b.key !== key && !want.includes(b.key) && bodyIn(sh, pl, b, T0)).length * 10
        + near.filter(b => !b.foe).reduce((t, b) => t + (DEGN[Terrain.pointCover(pl.ox, pl.oy, b.key, (x, y) => T0.in(x, y)) || ''] || 0), 0);
      if (n < top) { top = n; best = { key, pl, T0 }; if (!n) break; }
    }
    return best;
  }
  // Run fn (the saves of the creatures ids caught in foe e's area ab) with that point of origin known to X.foeCover.
  X.withFoeOrigin = (e, ab, ids, fn) => {
    const was = foeCast; let o = null;
    try { o = foeOrigin(e, ab, (ids || []).map(String)); } catch (x) { console.warn('Areas', x); }
    foeCast = o;
    try { return fn(); } finally { foeCast = was; }
  };
  // The cover creature kt has from the point of origin of the area foe ks is resolving: '' | 'half' | 'three-quarters' | 'total', or null.
  X.foeCover = (ks, kt) => (foeCast && foeCast.key === String(ks) ? Terrain.pointCover(foeCast.pl.ox, foeCast.pl.oy, String(kt), (x, y) => foeCast.T0.in(x, y)) : null);

  // ---------- party members caught in the area ----------
  const NAMES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  function pcSave(abil, dc, label, picked, caster) {      // picked: chosen as a target (Bane on a party member), not caught in an area
    let cover = 0; try { cover = abil === 'dex' && caster && window.Terrain && Terrain.saveBonus ? (Terrain.saveBonus(caster, P.activeId) || 0) : 0; } catch (x) { cover = 0; }   // walls between the area's origin and them (js/terrain.js)
    const v = pcSaveRoll(abil, dc, { spell: true, cover });
    logMsg(`🎲 **${$('charName').value || 'You'}: ${NAMES[abil] || abil} Save** (${label}${picked ? '' : ', in the area'}): ${v.autoFail ? '**automatic FAIL**' : `${v.math}: ${v.ok ? 'success' : '**fail**'}`}${v.notes.length ? `\n*${v.notes.join('; ')}*` : ''}`);
    return v.ok;
  }
  // Sculpt Spells: one of the cast's protected creatures is used up (js/spellcast.js sets Spells.sculpt for that cast only)
  const sculpted = () => { const sc = window.Spells && Spells.sculpt; if (!sc || !(sc.left > 0)) return false; sc.left--; return true; };
  // A party member in a damaging save spell's area (js/spellcast.js, after the cast is written): d is the damage the caster rolled.
  X.hitMember = (id, i, dc, d, s, picked) => {      // picked: chosen on their card (Dissonant Whispers), not caught in an area
    const caster = String(P.activeId); let condOn = null;
    const sculpt = sculpted();      // Sculpt Spells (the caster's Evocation): succeeds, no damage
    const careful = !sculpt && !!(window.Metamagic && Metamagic.careful && Metamagic.careful());      // Careful Spell: succeeds, no damage
    asMember(String(id), () => {
      const who = $('charName').value || 'You';
      if (careful || sculpt) { logMsg(`🔮 ${who} ${verbFor(who, 'is')} spared by ${sculpt ? 'Sculpt Spells' : 'Careful Spell'}: the save against ${s.name} succeeds and deals no damage.`); return; }
      const proof = window.SpellFX && SpellFX.sleepProofPc ? SpellFX.sleepProofPc(s.name) : null;      // Sleep: an elf, Immunity to Exhaustion
      if (proof) logMsg(`🛡️ ${who} ${verbFor(who, 'is')} ${proof}: the save against ${s.name} succeeds.`);
      const ok = proof ? true : pcSave(i.save, dc, s.name, picked, caster);
      if (d && d.total > 0) {
        let factor = i.saveRider ? 1 : ok ? (i.saveHalf ? 0.5 : 0) : 1, note = '';
        let prof = null; try { prof = window.FX && FX.profile ? FX.profile() : null; } catch (e) { prof = null; }
        if (i.save === 'dex' && i.saveHalf && !i.saveRider && prof && prof.evasion && !pcRestrictions().blocked.action) { factor = ok ? 0 : 0.5; note = `Evasion: ${ok ? 'no damage' : 'half damage'}`; }
        const amount = Math.floor(d.total * factor);
        if (amount > 0) {
          const types = Object.entries(d.byType || {}).filter(([, v]) => v > 0);
          let parts = types.length ? types.map(([t, v]) => ({ amount: Math.floor(v * factor), type: t })) : [{ amount, type: String(((i.damage || [])[0] || {}).type || '').toLowerCase() }];
          const short = amount - parts.reduce((t, x) => t + x.amount, 0); if (short > 0 && parts.length) parts[0].amount += short;   // half of the total, rounded down once
          const inc = window.FX ? FX.incoming(parts, { attack: false }) : null, take = inc ? inc.total : amount;
          if (inc && inc.lines.length) logMsg(inc.lines.join('\n'));
          const why = [note].concat(inc ? inc.notes : []).filter(Boolean);
          logMsg(`💥 ${who} ${verbFor(who, 'is')} ${picked ? 'hit by' : 'caught in'} ${s.name}: ${verbFor(who, 'takes')} **${take}**${why.length ? ` *(${why.join('; ')})*` : ''}.`);
          if (take > 0) damagePlayer(take, s.name);
        } else if (note) logMsg(`*${note}*`);
      }
      if (!ok && i.condition && (n($('charHP').value) > 0)) {
        setCondition(i.condition, true, caster); condOn = i.condition;
        if (window.SpellFX && SpellFX.repeatPc) SpellFX.repeatPc(caster, s, i, dc);      // Sleep, Weird...: the save again at the end of their turns (js/spellrules.js)
      }
    });
    const cc = S.concentration;
    if (condOn && cc && cc.spell === s.name && !(cc.conds || []).some(x => String(x.memberId) === String(id) && x.cond === condOn)) (cc.conds = cc.conds || []).push({ memberId: String(id), cond: condOn });
  };
  // A party member in an area that puts an effect on those who fail (Faerie Fire, Slow...).
  X.effectMember = (id, i, dc, s) => {
    { const sc = sculpted(); if (sc || (window.Metamagic && Metamagic.careful && Metamagic.careful())) { logMsg(`🔮 ${memberName(memberById(String(id)))} is spared by ${sc ? 'Sculpt Spells' : 'Careful Spell'}: the save against ${s.name} succeeds.`); return; } }
    const caster = String(P.activeId), ok = asMember(String(id), () => pcSave(i.save, dc, s.name, !i.area, caster)); if (ok) return;
    const ef = i.effect || {};
    Spells.addEffect(String(id), { name: s.name, mods: ef.mods || {}, source: P.activeId, conc: !!i.concentration, rounds: i.concentration ? null : (ef.turns || 1) });
    logMsg(`🌟 ${memberName(memberById(String(id)))}: ${s.name}${Spells.effectText ? ` (${Spells.effectText(ef)})` : ''}.`);
  };
  // A Concentration spell's conditions on party members end with it.
  if (window.SpellFX && SpellFX.concEnded) { const ce = SpellFX.concEnded; SpellFX.concEnded = function (spell, c) {
    try { const by = String(P.activeId); ((c && c.conds) || []).forEach(x => { if (!x.memberId) return; const conds = x.memberId === by ? S.conditions : ((memberById(x.memberId) || {}).data || {}).conditions;
      if (conds && conds[x.cond] && String(conds[x.cond].source) === by) { if (x.memberId === by) setCondition(x.cond, false, 'manual', null, true); else delete conds[x.cond]; } }); } catch (e) { console.error('Areas', e); }
    return ce.apply(this, arguments); }; }

  // ---------- placing it on the map ----------
  const armed = () => { const a = B.armed; if (!a || a.kind !== 'spell' || a.repeat) return null; const s = S.spells.find(x => x.id === a.id); const sh = s ? X.of(s) : null; return sh ? { a, s, sh } : null; };
  let hover = null;          // { place, ok } under the pointer
  function draw() {
    const board = document.getElementById('bmBoard'); let el = document.getElementById('bmArea');
    const cur = on() && board ? armed() : null;
    if (!cur || !casterBox()) { if (el) el.remove(); hover = null; return; }
    if (!el) { el = document.createElement('div'); el.id = 'bmArea'; el.className = 'bm-area'; board.appendChild(el); el.addEventListener('pointermove', move); el.addEventListener('click', place); el.addEventListener('pointerleave', () => { hover = null; paint(); }); el.addEventListener('contextmenu', ev => { ev.preventDefault(); B.disarm(); }); }
    el.title = `${cur.s.name}: ${cur.sh.label}${cur.sh.self ? ' from you' : ''}. Click to place it; everyone inside is picked. Right-click or Esc cancels.`;
    paint();
  }
  X.draw = draw;
  const pxl = v => v * st().cell * st().zoom;
  function paint() {
    const el = document.getElementById('bmArea'); if (!el) return;
    const cur = armed(); if (!cur) return;
    const a = cur.a, s0 = st();
    const show = hover || (a.area ? { place: a.area, ok: true } : null) || (cur.sh.shape === 'emanation' ? { place: X.placeAt(cur.sh, 0, 0), ok: true } : null);
    if (!show || !show.place) { el.innerHTML = ''; return; }
    const cells = X.cells(cur.sh, show.place), ins = X.inside(cur.sh, show.place).filter(b => b.foe || !cur.sh.choose);
    const sq = [...cells].map(k => { const [x, y] = k.split(',').map(Number); return `<i style="left:${pxl(x) + s0.ox * s0.zoom}px;top:${pxl(y) + s0.oy * s0.zoom}px;width:${pxl(1)}px;height:${pxl(1)}px"></i>`; }).join('');
    const p = show.place, dot = p.ox !== undefined ? `<b style="left:${pxl(p.ox) + s0.ox * s0.zoom}px;top:${pxl(p.oy) + s0.oy * s0.zoom}px"></b>` : '';
    const names = ins.map(b => b.foe ? (S.enemies.find(e => 'e:' + e.id === b.key) || {}).name : memberName(memberById(b.key))).filter(Boolean);
    const tip = `<span class="bm-area-tip">${esc(cur.s.name)} · ${esc(cur.sh.label)}${show.ok ? '' : ' · out of range or no clear path'}${names.length ? ': ' + esc(names.join(', ')) : ''}</span>`;
    el.classList.toggle('bad', !show.ok);
    el.innerHTML = sq + dot + tip;
  }
  function pointAt(ev) { const board = document.getElementById('bmBoard'), r = board.getBoundingClientRect(), s0 = st(); return { fx: ((ev.clientX - r.left) / s0.zoom - s0.ox) / s0.cell, fy: ((ev.clientY - r.top) / s0.zoom - s0.oy) / s0.cell }; }
  function move(ev) { const cur = armed(); if (!cur) return; const { fx, fy } = pointAt(ev); const pl = X.placeAt(cur.sh, fx, fy); hover = pl ? { place: pl, ok: X.reachable(cur.sh, pl) } : null; paint(); }
  function place(ev) {
    const cur = armed(); if (!cur) return;
    const { fx, fy } = pointAt(ev); const pl = X.placeAt(cur.sh, fx, fy); if (!pl) return;
    X.choose(pl);
  }
  // Put the armed spell's area at a placement: everyone inside is picked.
  X.choose = pl => {
    const cur = armed(); if (!cur) return false;
    if (!X.reachable(cur.sh, pl)) { logMsg(`🚫 ${cur.s.name}: that point is out of range (${cur.sh.range} ft) or you have no clear path to it.`); return false; }
    const ins = X.inside(cur.sh, pl).filter(b => b.foe || !cur.sh.choose);
    cur.a.area = pl; cur.a.picked = ins.map(b => b.foe ? b.id : b.key);
    if (cur.a.max < 99 && cur.a.picked.length > cur.a.max) { cur.a.picked = cur.a.picked.slice(0, cur.a.max); logMsg(`📐 ${cur.s.name} takes at most ${cur.a.max}: the first ${cur.a.max} inside are picked (click the cards to change them).`); }
    const foes = ins.filter(b => b.foe).length, pals = ins.filter(b => !b.foe).map(b => memberName(memberById(b.key)));
    if (!ins.length) logMsg(`📐 ${cur.s.name}: nobody is in that area.`);
    else if (pals.length) logMsg(`⚠️ ${cur.s.name}: ${pals.join(', ')} ${pals.length > 1 ? 'are' : 'is'} in the area too (${foes} foe${foes === 1 ? '' : 's'}). Cast to hit everyone inside, or place it again.`);
    hover = null; B.render(); return true;
  };
  // Cast with targets you picked on the cards: they must fit in one area. A placed area's point of origin stays known while the
  // cast resolves, for the cover its saves get (X.coverIn).
  let casting = null;
  { const cp = B.castPicked; B.castPicked = function () {
    const cur = armed();
    if (cur && !cur.a.area && cur.a.picked.length > 1) {
      const f = X.fits(cur.s, cur.a.picked);
      if (f && !f.ok) { logMsg(`🚫 Can't cast ${cur.s.name}: those targets don't fit in one ${cur.sh.label}${cur.sh.self ? ' from you' : ''}.`); return; }
    }
    const pl = cur ? cur.a.area || X.originFor(cur.s, cur.a.picked) : null, was = casting; casting = pl ? { id: cur.s.id, sh: cur.sh, place: pl } : null;
    try { return cp.apply(this, arguments); } finally { casting = was; }
  }; }
  // The cover creature kt has from the point of origin of spell s's placed area (while it is placed or being cast), cast by kc:
  // '' | 'half' | 'three-quarters' | 'total', or null when no placed point is known (an Emanation, cards picked by hand, an Auto cast).
  X.coverIn = (s, kc, kt) => {
    if (!s || !on()) return null;
    const cur = armed(), o = casting && casting.id === s.id ? casting : cur && cur.s.id === s.id && cur.a.area ? { sh: cur.sh, place: cur.a.area } : null;
    if (!o || o.place.ox === undefined || String(o.place.casterKey) !== String(kc)) return null;
    const T0 = tester(o.sh, o.place);
    return Terrain.pointCover(o.place.ox, o.place.oy, String(kt), (x, y) => T0.in(x, y));
  };
  // Picking on a card after placing: the picks are yours again.
  { const pk = B.pick; B.pick = function () { const cur = armed(); if (cur && cur.a.area) delete cur.a.area; return pk.apply(this, arguments); }; }
  // Redraw with the map.
  { const up = BattleMap.update; BattleMap.update = function () { const r = up.apply(this, arguments); try { draw(); } catch (e) { console.error('Areas', e); } return r; }; }
})();
