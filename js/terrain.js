// =====================================================================
// TERRAIN: walls, line of sight, cover, difficult terrain and movement
// modes on the grid map (2024 rules, SRD 5.2.1 "Movement and Position",
// "Cover", and the glossary entries Climbing, Crawling, Difficult
// Terrain, Falling, Flying, Jumping, Speed and Swimming).
// ---------------------------------------------------------------------
// What you can paint on a map (⚙️ Set up → 🧱 Paint terrain):
//   wall       a solid square: nothing moves or sees through it
//   wall line  a thin wall on a grid line (click near the line, or drag along it)
//   difficult  Difficult Terrain: each foot costs 1 extra foot
//   water      deep water: swimming costs 1 extra foot per foot unless
//              you have a Swim Speed
//   ice        slippery ice: Difficult Terrain; the first move onto it on a
//              turn, or starting a turn on it, is a DC 10 Dexterity save or
//              Prone (once a turn; a Prone fall ends the move). Not in the air.
//   door       a door on a grid line: a wall line while closed (js/doors.js:
//              opening, locks, bars, forcing and breaking it)
// Cover is worked out from the walls and the creatures in the way: trace
// lines from a corner of the attacker's space to the four corners of a
// square of the target. Walls blocking 1-2 lines give Half Cover (+2 AC
// and Dexterity saves), 3 lines Three-Quarters Cover (+5), all 4 Total
// Cover (can't be targeted). Another creature in the way gives Half
// Cover. A picker on each card adds cover by hand (theatre of the mind,
// or furniture the map doesn't show). Only the best degree counts.
// Movement follows the shortest path: walls block it, Difficult Terrain
// and hostile creatures' spaces cost double, Prone creatures crawl
// (1 extra foot per foot), and you can't cut a wall's corner.
// Special speeds for a character go in the Speed box on the sheet:
// "30ft, fly 60, climb 30, swim 30". Height above the ground is kept on
// each token (st.tokens[key].z, in feet) and counts toward distance.
// Saved with the map (localStorage soloDndMap): terrain, edges, token z.
// Hand cover: foe.cover, P.cover[memberId].
// =====================================================================
(function () {
  if (!window.Battle || !window.BattleMap || !BattleMap._) return;
  const B = window.Battle, M = window.BattleMap, I = M._;
  const T = window.Terrain = {};
  const SQ = 5, INSET = 0.02;
  const st = () => M.state();
  const G = () => M.all();
  const tok = k => st().tokens[k];
  const keyOf = x => I.keyOf(x);
  const isFoeKey = k => typeof k === 'string' && k.startsWith('e:');
  const foeOf = k => S.enemies.find(e => 'e:' + e.id === k) || null;
  const nameOf = k => { if (isFoeKey(k)) { const e = foeOf(k); return e ? e.name : 'Foe'; } const m = memberById(k); return m ? memberName(m) : 'Someone'; };
  const condsOf = k => { if (isFoeKey(k)) { const e = foeOf(k); return (e && e.conditions) || {}; } if (k === String(P.activeId)) return S.conditions || {}; const m = memberById(k); return (m && m.data && m.data.conditions) || {}; };
  const has = (k, c) => isOn(condsOf(k)[c]);
  const INCAP = INCAP_CONDITIONS;
  // The SRD stat block behind a foe ("srd:goblin-warrior" is "goblin-warrior").
  const monsterOf = e => { const M0 = window.SRDEngine && SRDEngine.MONSTERS; const k = String((e && (e.slug || e.monster)) || ''); return (M0 && (M0[k] || M0[k.replace(/^[a-z0-9]+:/i, '')])) || null; };
  T.monsterOf = monsterOf;
  const incap = k => INCAP.some(c => has(k, c));

  // ---------- what is painted ----------
  let ver = 0;                                   // goes up whenever terrain changes (redraw + caches)
  const terr = () => st().terrain || (st().terrain = {});
  const edges = () => st().edges || (st().edges = {});
  const at = (x, y) => (st().terrain || {})[x + ',' + y] || '';
  const wallAt = (x, y) => at(x, y) === 'wall';
  const edge = (x, y, o) => !!(st().edges || {})[x + ',' + y + ',' + o];
  T.at = at; T.version = () => ver; T.touch = () => { ver++; };   // another map object under the same id (🗺️ Map Prep): redraw
  // A footprint that covers a wall square can't stand there.
  T.solid = (x, y, s, squeeze) => { const t = st().terrain; if (!t) return false; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) if (t[(x + i) + ',' + (y + j)] === 'wall') return !(squeeze && T.squeezed(x, y, s)); return false; };
  // Squeezing (PHB 2024 Difficult Terrain: "a narrow opening sized for a creature one size smaller than you"): on the grid, a
  // Large or bigger creature can stand where walls leave room for a creature one size smaller (a square fewer across); each
  // foot moved there costs 1 extra foot. Medium and smaller creatures all take one square, so the grid can't show their gaps.
  const clear = (x, y, n) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (wallAt(x + i, y + j)) return false; return true; };
  T.squeezed = (x, y, s) => { if (s < 2) return false; for (let oj = 0; oj < 2; oj++) for (let oi = 0; oi < 2; oi++) if (clear(x + oi, y + oj, s - 1)) return true; return false; };
  const BRUSHES = [['', 'Off (move tokens)'], ['wall', '🧱 Wall (square)'], ['edge', '➖ Wall line'], ['difficult', '🌿 Difficult terrain'], ['water', '💧 Deep water'], ['ice', '🧊 Slippery ice'], ['door', '🚪 Door'], ['erase', '🧽 Erase']];
  T.brush = () => G().tbrush || '';
  T.brushing = () => !!G().tbrush;
  T.setBrush = v => { G().tbrush = BRUSHES.some(b => b[0] === v) ? v : ''; if (G().tbrush) { G().brush = ''; G().open = true; } I.save(); I.rebuild(); M.update(); };
  T.set = (x, y, v) => { if (x < 0 || y < 0 || x >= st().cols || y >= st().rows) return; const k = x + ',' + y; if (v) terr()[k] = v; else delete terr()[k]; ver++; };
  T.setEdge = (x, y, o, on) => { const k = x + ',' + y + ',' + o; if (on) edges()[k] = 1; else delete edges()[k]; ver++; };
  T.clear = () => { st().terrain = {}; st().edges = {}; ver++; I.save(); I.rebuild(); B.render(); if (M.prepping && M.prepping()) M.update(); };
  // The nearest grid line to a point given in squares (fractions): { x, y, o }.
  function nearestEdge(fx, fy) {
    const cx = Math.floor(fx), cy = Math.floor(fy), rx = fx - cx, ry = fy - cy;
    const d = [[rx, cx, cy, 'v'], [1 - rx, cx + 1, cy, 'v'], [ry, cx, cy, 'h'], [1 - ry, cx, cy + 1, 'h']].sort((a, b) => a[0] - b[0])[0];
    return { x: d[1], y: d[2], o: d[3] };
  }
  // Painting: map.js calls this for every square the pointer passes while a terrain brush is on.
  // Wall lines follow the drag instead of jumping to whichever grid line is nearest at each moment (that made
  // right-angle stubs whenever the pointer passed a corner of a square):
  // - a click toggles the nearest grid line, as before (the first line of a stroke decides add or remove);
  // - a drag keeps to ONE grid line, the one the pointer is heading along, and paints each square of it the drag
  //   covers at least half of (so a fast drag leaves no gaps);
  // - it turns a corner only when the pointer is more than TURN squares off that line.
  const LOCK = 0.5, TURN = 0.75;
  let stroke = null;                             // { on, first, was, sx, sy, axis, line, from }
  T.paintStart = () => { stroke = null; };
  function setEdgeIf(x, y, o, on) {
    const c = st(); if (x < 0 || y < 0 || (o === 'h' ? x >= c.cols || y > c.rows : x > c.cols || y >= c.rows)) return false;
    if (edge(x, y, o) === on) return false; T.setEdge(x, y, o, on); return true;
  }
  function paintRun(o, line, a, b, on) {
    const lo = Math.min(a, b), hi = Math.max(a, b); let ch = false;
    for (let i = Math.floor(lo); i < Math.ceil(hi); i++) if (Math.min(hi, i + 1) - Math.max(lo, i) >= 0.5 - 1e-9) ch = (o === 'h' ? setEdgeIf(i, line, 'h', on) : setEdgeIf(line, i, 'v', on)) || ch;
    return ch;
  }
  function paintEdge(fx, fy) {
    const c = st();
    if (!stroke) {
      if (fx < 0 || fy < 0 || fx >= c.cols || fy >= c.rows) return false;
      const e = nearestEdge(fx, fy), was = edge(e.x, e.y, e.o);
      stroke = { on: !was, first: e, was, sx: fx, sy: fy, axis: null };
      T.setEdge(e.x, e.y, e.o, !was); return true;
    }
    fx = Math.max(0, Math.min(c.cols, fx)); fy = Math.max(0, Math.min(c.rows, fy));
    let ch = false;
    if (!stroke.axis) {
      const dx = Math.abs(fx - stroke.sx), dy = Math.abs(fy - stroke.sy); if (Math.max(dx, dy) < LOCK) return false;
      const e = stroke.first, along = e.o === 'h' ? dx : dy, across = e.o === 'h' ? dy : dx;
      const axis = across > along * 1.5 ? (e.o === 'h' ? 'v' : 'h') : e.o;
      if (axis !== e.o) {                        // the click landed nearer the other kind of line than the one being drawn: take that stub back
        if (edge(e.x, e.y, e.o) !== stroke.was) { T.setEdge(e.x, e.y, e.o, stroke.was); ch = true; }
        stroke.line = axis === 'h' ? Math.round(stroke.sy) : Math.round(stroke.sx);
      } else stroke.line = axis === 'h' ? e.y : e.x;
      stroke.axis = axis; stroke.from = axis === 'h' ? stroke.sx : stroke.sy;
    }
    const h = stroke.axis === 'h', pos = h ? fx : fy, side = h ? fy : fx;
    if (Math.abs(side - stroke.line) > TURN) {   // well off the line: turn the corner at the nearest crossing
      const corner = Math.round(pos);
      ch = paintRun(stroke.axis, stroke.line, stroke.from, corner, stroke.on) || ch;
      stroke.from = stroke.line; stroke.line = corner; stroke.axis = h ? 'v' : 'h';
      return paintRun(stroke.axis, stroke.line, stroke.from, side, stroke.on) || ch;
    }
    return paintRun(stroke.axis, stroke.line, stroke.from, pos, stroke.on) || ch;
  }
  T.paint = (fx, fy) => {
    const b = T.brush(); if (!b) return false;
    if (b === 'edge') return paintEdge(fx, fy);
    const x = Math.floor(fx), y = Math.floor(fy);
    if (x < 0 || y < 0 || x >= st().cols || y >= st().rows) return false;
    if (b === 'erase') {
      let ch = false; if (at(x, y)) { T.set(x, y, ''); ch = true; }
      const e = nearestEdge(fx, fy); if (edge(e.x, e.y, e.o) && Math.min(fx - x, 1 - (fx - x), fy - y, 1 - (fy - y)) < 0.3) { T.setEdge(e.x, e.y, e.o, false); ch = true; }
      return ch;
    }
    if (at(x, y) === b) return false;
    if (b === 'wall' && Object.entries(st().tokens).some(([k, p]) => I.liveKey(k) && x >= p.x && x < p.x + I.sizeOf(k) && y >= p.y && y < p.y + I.sizeOf(k))) return false;   // not under a token
    T.set(x, y, b); return true;
  };

  // ---------- sizes and sides ----------
  const RANK = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4, gargantuan: 5 };
  function sizeRank(k) {
    if (isFoeKey(k)) { const e = foeOf(k); const m = monsterOf(e); return RANK[String((m && m.size) || (e && e.size) || 'medium').toLowerCase().split(/\s|\//)[0]] ?? 2; }
    const m = memberById(k); const race = m ? (k === String(P.activeId) ? $('charRace').value : (m.data || {}).race) : '';
    return RANK[String((typeof SPECIES !== 'undefined' && SPECIES[race] && SPECIES[race].size) || 'medium').toLowerCase()] ?? 2;
  }
  const hostile = (a, b) => isFoeKey(a) !== isFoeKey(b);
  const zOf = k => (tok(k) && tok(k).z) || 0;
  const vOverlap = (z1, s1, z2, s2) => z1 < z2 + s2 * SQ && z2 < z1 + s1 * SQ;
  // Squares (as feet) between footprints: a (size sa) at ax,ay,az and b at bx,by,bz.
  function gap(ax, ay, sa, az, bx, by, sb, bz) {
    const gx = Math.max(0, bx - (ax + sa - 1), ax - (bx + sb - 1)), gy = Math.max(0, by - (ay + sa - 1), ay - (by + sb - 1));
    const gz = az === bz ? 0 : Math.max(0, Math.abs(az - bz) / SQ - ((az < bz ? sa : sb) - 1));
    return Math.max(gx, gy, gz) * SQ;
  }
  T.gapFn = gap;
  // Feet between token `other` where it stands and token `mover` if it stood at x,y.
  T.gapAt = (other, mover, x, y) => { const o = tok(other); if (!o) return Infinity; return gap(o.x, o.y, I.sizeOf(other), o.z || 0, x, y, I.sizeOf(mover), zOf(mover)); };

  // ---------- lines of sight and cover ----------
  // Closed test: does the segment touch the box x0..x1, y0..y1?
  function segBox(ax, ay, bx, by, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
    const clip = (p, q) => { if (p === 0) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
    return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dy, ay - y0) && clip(dy, y1 - ay) && t0 <= t1;
  }
  let boxes = null, boxesVer = -1;               // walls as boxes [x0,y0,x1,y1], rebuilt when terrain changes
  function wallBoxes() {
    if (boxes && boxesVer === ver && boxes.map === st()) return boxes.list;
    const list = [];
    Object.entries(st().terrain || {}).forEach(([k, v]) => { if (v !== 'wall') return; const [x, y] = k.split(',').map(Number); list.push([x, y, x + 1, y + 1]); });
    Object.keys(st().edges || {}).forEach(k => { const [xs, ys, o] = k.split(','); const x = +xs, y = +ys; list.push(o === 'v' ? [x, y, x, y + 1] : [x, y, x + 1, y]); });
    boxes = { list, map: st() }; boxesVer = ver; return list;
  }
  const hitsAny = (list, ax, ay, bx, by) => {
    const lx = Math.min(ax, bx), hx = Math.max(ax, bx), ly = Math.min(ay, by), hy = Math.max(ay, by);
    for (let i = 0; i < list.length; i++) { const b = list[i]; if (b[2] < lx || b[0] > hx || b[3] < ly || b[1] > hy) continue; if (segBox(ax, ay, bx, by, b[0], b[1], b[2], b[3])) return true; }
    return false;
  };
  const corners = (x, y) => [[x + INSET, y + INSET], [x + 1 - INSET, y + INSET], [x + INSET, y + 1 - INSET], [x + 1 - INSET, y + 1 - INSET]];
  const DEG = ['', 'half', 'three-quarters', 'total'];
  const maxDeg = (a, b) => DEG[Math.max(DEG.indexOf(a || ''), DEG.indexOf(b || ''))];
  T.maxDeg = maxDeg;
  T.lineBlocked = (ax, ay, bx, by) => hitsAny(wallBoxes(), ax, ay, bx, by);     // a wall between two points (in squares): js/areas.js
  // Cover of a target footprint (bx,by,sb) against an attacker footprint (ax,ay,sa). bodies: boxes of creatures in the way.
  function coverBetween(ax, ay, sa, bx, by, sb, bodies) {
    const walls = wallBoxes();
    if (!walls.length && !bodies.length) return '';
    let best = 3;
    const origins = [];
    for (let j = 0; j < sa; j++) for (let i = 0; i < sa; i++) corners(ax + i, ay + j).forEach(c => origins.push(c));
    for (let tj = 0; tj < sb && best > 0; tj++) for (let ti = 0; ti < sb && best > 0; ti++) {
      const tc = corners(bx + ti, by + tj);
      for (let o = 0; o < origins.length && best > 0; o++) {
        let w = 0, body = false;
        for (let c = 0; c < 4; c++) {
          if (hitsAny(walls, origins[o][0], origins[o][1], tc[c][0], tc[c][1])) w++;
          else if (!body && bodies.length && hitsAny(bodies, origins[o][0], origins[o][1], tc[c][0], tc[c][1])) body = true;
        }
        const deg = w >= 4 ? 3 : w === 3 ? 2 : w >= 1 ? 1 : body ? 1 : 0;
        if (deg < best) best = deg;
      }
    }
    return DEG[best];
  }
  let coverCache = {}, coverSig = '';
  // Everything a cached answer depends on: the terrain, where tokens stand, whose turn it is, and conditions.
  const condKeys = c => Object.keys(c || {}).filter(k => isOn(c[k])).join('.');
  const sig = () => [ver, G().current, JSON.stringify(st().tokens), S.combat.active ? S.combat.round + ':' + S.combat.turn : '', P.activeId, mode, condKeys(S.conditions),
    S.enemies.map(e => e.id + ':' + condKeys(e.conditions) + (e.reacted ? 'r' : '') + (e.hp > 0 ? '' : 'x')).join(','),
    P.members.map(m => m.id === P.activeId ? '' : condKeys((m.data || {}).conditions)).join(','), S.combat.active && B.turn().disengaged ? 'd' : '',
    $('charSpeed').value, window.Reactions && Reactions.sig ? Reactions.sig() : ''].join('|');
  function fresh() { const s = sig(); if (s !== coverSig) { coverSig = s; coverCache = {}; pathCache = {}; } }
  const bodiesBetween = (ka, kb) => {
    const out = []; const za = zOf(ka), zb = zOf(kb); if (za !== zb) return out;            // shooting over (or under) the crowd
    Object.entries(st().tokens).forEach(([k, p]) => { if (k === ka || k === kb || !I.liveKey(k) || (p.z || 0) !== za || (window.Mounts && (Mounts.pair(k, ka) || Mounts.pair(k, kb)))) return; const s = I.sizeOf(k); out.push([p.x + 0.15, p.y + 0.15, p.x + s - 0.15, p.y + s - 0.15]); });
    return out;
  };
  // Cover the map gives `b` against `a` ('' | 'half' | 'three-quarters' | 'total'), from where both tokens stand.
  function mapCover(ka, kb) {
    if (!M.on()) return '';
    const a = tok(ka), b = tok(kb); if (!a || !b || ka === kb) return '';
    fresh(); const ck = ka + '>' + kb; if (coverCache[ck] !== undefined) return coverCache[ck];
    return (coverCache[ck] = coverBetween(a.x, a.y, I.sizeOf(ka), b.x, b.y, I.sizeOf(kb), bodiesBetween(ka, kb)));
  }
  // Cover set by hand on a card.
  const handStore = () => P.cover || (P.cover = {});
  function handCover(k) { if (isFoeKey(k)) { const e = foeOf(k); return (e && e.cover) || ''; } return handStore()[k] || ''; }
  T.setCover = (x, v) => {
    v = DEG.includes(v) ? v : ''; const k = keyOf(x);
    if (isFoeKey(k)) { const e = foeOf(k); if (!e) return; if (v) e.cover = v; else delete e.cover; }
    else if (v) handStore()[k] = v; else delete handStore()[k];
    saveData(); B.render();
  };
  // The cover `target` has against `attacker`: the better of the map's and the card's.
  T.cover = (attacker, target) => { const ka = keyOf(attacker), kb = keyOf(target); return maxDeg(mapCover(ka, kb), handCover(kb)); };
  T.mapCover = (a, b) => mapCover(keyOf(a), keyOf(b));
  T.total = (a, b) => T.cover(a, b) === 'total';
  T.coverAC = c => c === 'half' ? 2 : c === 'three-quarters' ? 5 : 0;
  // ---------- spells: a clear path, and areas that start at a point ----------
  // A spell needs a clear path to its target, so the target can't be behind Total Cover. An area that starts at a point you choose
  // (Fireball) is measured from that point of origin instead. The app doesn't ask where the point is, so it takes the best one for the
  // caster: a point in the spell's range that the caster has a clear path to, with the target inside the area, and the least cover the
  // target has from any such point. Cones, Lines and Emanations start at the caster and use the ordinary cover.
  function spellArea(s) {
    if (!s || !window.Spells || !Spells.info) return null;
    const i = Spells.info(s); if (!i.area || /^(self|touch)/i.test(String(i.range || ''))) return null;
    const t = String(i.text || ''), m = /(\d+)-foot-radius/i.exec(t) || /(\d+)-foot[- ]Cube/i.exec(t);
    return { ft: m ? Math.max(SQ, +m[1]) : SQ, range: window.Range && Range.spellReach ? Range.spellReach(s) : null };
  }
  function areaCover(kc, kt, area) {
    const c = tok(kc), t = tok(kt), walls = wallBoxes(); if (!c || !t || !walls.length) return '';
    const sc = I.sizeOf(kc), sz = I.sizeOf(kt), n = Math.max(1, Math.round(area.ft / SQ)), cur = st();
    const from = []; for (let j = 0; j < sc; j++) for (let i = 0; i < sc; i++) corners(c.x + i, c.y + j).forEach(p => from.push(p));
    let best = 3;
    for (let iy = t.y - n + 1; iy <= t.y + sz - 1 + n && best > 0; iy++) for (let ix = t.x - n + 1; ix <= t.x + sz - 1 + n && best > 0; ix++) for (let q = 0; q < 4 && best > 0; q++) {
      // a grid corner, nudged into each of the four squares around it (so a point beside a thin wall is on one side of it)
      const qx = ix + (q & 1 ? INSET : -INSET), qy = iy + (q & 2 ? INSET : -INSET), sx = Math.floor(qx), sy = Math.floor(qy);
      if (sx < 0 || sy < 0 || sx >= cur.cols || sy >= cur.rows || wallAt(sx, sy)) continue;
      if (area.range !== null && gap(c.x, c.y, sc, 0, sx, sy, 1, 0) > area.range) continue;                 // the point must be in range
      if (!from.some(p => !hitsAny(walls, p[0], p[1], qx, qy))) continue;                                  // and the caster needs a clear path to it
      for (let tj = 0; tj < sz && best > 0; tj++) for (let ti = 0; ti < sz && best > 0; ti++) {
        const X = t.x + ti, Y = t.y + tj; if (X < ix - n || X > ix + n - 1 || Y < iy - n || Y > iy + n - 1) continue;   // this square is outside the area
        let w = 0; const tc = corners(X, Y); for (let k = 0; k < 4; k++) if (hitsAny(walls, qx, qy, tc[k][0], tc[k][1])) w++;
        const deg = w >= 4 ? 3 : w === 3 ? 2 : w >= 1 ? 1 : 0; if (deg < best) best = deg;
      }
    }
    return DEG[best];
  }
  // Cover of target kt from a point (a placed area's point of origin, in squares), DMG 2024 grid rule: lines from the point to
  // the corners of one of its squares in the area (inArea(x, y)), walls and other creatures in the way. null: no square in it.
  T.pointCover = (ox, oy, kt, inArea) => {
    const t = tok(kt); if (!M.on() || !t) return null;
    const walls = wallBoxes(), sz = I.sizeOf(kt), z = t.z || 0;
    const bodies = Object.entries(st().tokens).filter(([k, p]) => k !== kt && I.liveKey(k) && (p.z || 0) === z && !(window.Mounts && Mounts.pair(k, kt)))
      .map(([k, p]) => { const s = I.sizeOf(k); return [p.x + 0.15, p.y + 0.15, p.x + s - 0.15, p.y + s - 0.15]; });
    let best = 4;
    for (let j = 0; j < sz && best > 0; j++) for (let i = 0; i < sz && best > 0; i++) {
      const X = t.x + i, Y = t.y + j; if (!inArea(X, Y)) continue;
      let w = 0, body = false; corners(X, Y).forEach(c => { if (hitsAny(walls, ox, oy, c[0], c[1])) w++; else if (!body && hitsAny(bodies, ox, oy, c[0], c[1])) body = true; });
      const deg = w >= 4 ? 3 : w === 3 ? 2 : w >= 1 ? 1 : body ? 1 : 0; if (deg < best) best = deg;
    }
    return best > 3 ? null : DEG[best];
  };
  // The cover the map gives `target` against spell `s` cast by `caster`: from the point of origin of its placed area (js/areas.js), else as below.
  T.spellMapCover = (caster, target, s) => {
    const placed = window.Areas && Areas.coverIn ? Areas.coverIn(s, keyOf(caster), keyOf(target)) : null; if (placed !== null) return placed;
    const kc = keyOf(caster), kt = keyOf(target), a = spellArea(s);
    if (!a || !M.on() || !tok(kc) || !tok(kt)) return mapCover(kc, kt);
    fresh(); const ck = 'a|' + kc + '>' + kt + '|' + a.ft + '|' + a.range;
    return coverCache[ck] !== undefined ? coverCache[ck] : (coverCache[ck] = areaCover(kc, kt, a));
  };
  T.spellCover = (caster, target, s) => maxDeg(T.spellMapCover(caster, target, s), handCover(keyOf(target)));
  let spellNow = null;                           // the spell being cast or previewed (set around castSpell and Spells.preview, below)
  // Bonus to a Dexterity save by `target` against something `source` does.
  // A foe's area being resolved: from its point of origin (js/areas.js foeCover).
  T.saveBonus = (source, target) => {
    const fa = window.Areas && Areas.foeCover ? Areas.foeCover(keyOf(source), keyOf(target)) : null;
    return T.coverAC(fa !== null ? maxDeg(fa, handCover(keyOf(target))) : spellNow ? T.spellCover(source, target, spellNow) : T.cover(source, target));
  };
  const COVER_LABEL = { '': 'No cover', half: 'Half cover (+2 AC, +2 Dexterity saves)', 'three-quarters': 'Three-quarters cover (+5 AC, +5 Dexterity saves)', total: "Total cover (can't be targeted)" };
  const COVER_SHORT = { '': 'None', half: 'Half', 'three-quarters': '¾', total: 'Total' };
  T.COVER_LABEL = COVER_LABEL;
  // Picker for a card: the cover this creature has (against the active character for a foe; against the targeted foe for a party member).
  T.pickerHTML = x => {
    const k = keyOf(x), foe = isFoeKey(k);
    const other = foe ? String(P.activeId) : (S.targetId != null && S.enemies.some(e => e.id === S.targetId) ? 'e:' + S.targetId : null);
    const auto = other ? mapCover(other, k) : '', hand = handCover(k), now = maxDeg(auto, hand);
    const call = foe ? `Terrain.setCover(${foeOf(k).id}, this.value)` : `Terrain.setCover('${k}', this.value)`;
    return `<select class="bt-cover cv-${now || 'none'}" onchange="${call}" title="${esc(COVER_LABEL[now])}${auto ? ' · from the map' : ''}. Set cover by hand for things the map doesn't show.">
      <option value="" ${hand ? '' : 'selected'}>🧱 ${hand ? 'Auto' : 'Cover: ' + COVER_SHORT[now]}</option>${['half', 'three-quarters', 'total'].map(v => `<option value="${v}" ${hand === v ? 'selected' : ''}>🧱 ${COVER_SHORT[v]} cover</option>`).join('')}</select>`;
  };

  // ---------- speeds and movement modes ----------
  // "30ft, fly 60, climb 30, swim 30 (hover)" -> { walk, fly, climb, swim, burrow, hover }
  function parseSpeeds(text) {
    const s = String(text || ''); const n = re => { const m = re.exec(s); return m ? parseInt(m[1]) || 0 : 0; };
    const w = parseInt(s); return { walk: isNaN(w) ? 30 : w, fly: n(/fly\s*:?\s*(\d+)/i), climb: n(/climb\s*:?\s*(\d+)/i), swim: n(/swim\s*:?\s*(\d+)/i), burrow: n(/burrow\s*:?\s*(\d+)/i), hover: /hover/i.test(s) };
  }
  T.parseSpeeds = parseSpeeds;
  const fmtSpeeds = sp => `${sp.walk}ft` + ['fly', 'climb', 'swim', 'burrow'].filter(k => sp[k] > 0).map(k => `, ${k} ${sp[k]}`).join('') + (sp.hover && sp.fly ? ' (hover)' : '');
  // the speeds typed in the Speed box (kept with the sheet)
  function typedSpeeds(k) {
    const act = k === String(P.activeId); const m = memberById(k);
    return parseSpeeds(act ? $('charSpeed').value : (m && m.data && m.data.speed));
  }
  // and with the magic items worn: Ring of Swimming, Slippers of Spider Climbing, a Broom of Flying ridden (js/itemfx.js)
  // a rider moves at its mount's speeds (js/mounts.js)
  const riding = k => !!(window.Mounts && Mounts.mountOf(k));
  // a spell's Fly Speed on the member (the Fly spell: mods.flySpeed, js/spellfx.js); 0 when none
  function spellFly(k) {
    if (!isMemberId(k)) return 0; let list = [];
    try { list = String(k) === String(P.activeId) ? (S.effects || []) : ((memberById(k) || {}).data || {}).effects || []; } catch (e) { list = []; }
    return list.reduce((m, e) => Math.max(m, parseInt(e && e.mods && e.mods.flySpeed) || 0), 0);
  }
  // the Beast form's speeds while the member is in Wild Shape (js/wildshape.js); null when not
  function formSpeeds(k) {
    if (!isMemberId(k) || !window.WildShape || !WildShape.formFor) return null;
    try { const act = String(k) === String(P.activeId), m = act ? null : memberById(k); const d = act ? S : (m ? (typeof memberData === 'function' ? memberData(m) : m.data) : null); const f = d ? WildShape.formFor(d) : null; return f && f.speed ? f.speed : null; } catch (e) { return null; }
  }
  // the Fly Speed that Speed folds in (effSpeed, js/features-ui.js): the Fly spell's or the Beast form's
  const foldedFly = k => Math.max(spellFly(k), (formSpeeds(k) || {}).fly || 0);
  T.foldedFly = foldedFly;   // js/combat.js sheetSpeeds: it gets a hero at Speed 0 moving
  function memberSpeeds(k) {
    if (riding(k)) k = String(Mounts.mountOf(k));
    let sp = typedSpeeds(k); sp = window.ItemFX && ItemFX.speeds ? ItemFX.speeds(k, sp) : sp;
    // a Beast form's fly, swim, climb and burrow speeds (the Speed box says them too, unless it was edited by hand)
    const fs = formSpeeds(k); if (fs) { const o = Object.assign({}, sp); ['fly', 'swim', 'climb', 'burrow'].forEach(x => { if ((parseInt(fs[x]) || 0) > (o[x] || 0)) o[x] = parseInt(fs[x]) || 0; }); if (fs.hover && o.fly) o.hover = true; sp = o; }
    const f = spellFly(k); return f > (sp.fly || 0) ? Object.assign({}, sp, { fly: f }) : sp;
  }
  function foeSpeeds(e) {
    const s = foeSpeedObj(e && e.speed); const o = s && typeof s === 'object' ? s : { walk: 30 };   // text ("0 ft") is read as a stat block's speeds (js/combat.js)
    const n = v => parseInt(v) || 0;
    return { walk: o.walk === undefined ? (o.fly ? 0 : 30) : n(o.walk), fly: n(o.fly), climb: n(o.climb), swim: n(o.swim), burrow: n(o.burrow), hover: !!o.hover || /hover/i.test(String(o.fly || '')) };
  }
  T.speedsOf = x => { const k = keyOf(x); return isFoeKey(k) ? foeSpeeds(foeOf(k)) : memberSpeeds(k); };
  // Type a special speed for the character on screen (kept in the Speed box, so it is saved with the sheet).
  T.setSpeed = (kind, v) => {
    const sp = typedSpeeds(String(P.activeId)); sp[kind] = Math.max(0, Math.round((parseInt(v) || 0) / 5) * 5);
    $('charSpeed').value = fmtSpeeds(sp); if (!memberSpeeds(String(P.activeId)).fly && mode === 'fly') mode = 'walk';
    saveData(); I.rebuild(); B.render();
  };
  // The active character's speed for a mode right now. Changes to Speed (conditions, Exhaustion, features) move every special speed by the same amount.
  function pcSpeed(m) {
    const me = String(P.activeId), ride = riding(me);
    const sp = memberSpeeds(me); const now = B.speedNow ? B.speedNow() : sp.walk;
    // Speed (and so B.speedNow) has a Fly Speed folded in (effSpeed, js/features-ui.js: the Fly spell, a flying Beast form), so the
    // Battle view's moves can fly. On the map walking, crawling, jumping, swimming and climbing use the true walking Speed;
    // only Fly mode uses the Fly Speed.
    const ff = ride ? 0 : foldedFly(me);   // asked of the feature profile only while there is a Fly Speed to fold
    const diff = () => (parseInt(FX.speed()) || 0) - (parseInt(FX.walkSpeed()) || 0);      // FX.hold: one profile for both
    const fold = ff && window.FX && FX.walkSpeed && FX.speed ? Math.max(0, FX.hold ? FX.hold(diff) : diff()) : 0;
    // A hero who can't walk ("0ft, fly 40", a Speed of 0 with the Fly spell or a Broom of Flying): Speed is built on the Fly Speed (the
    // Swim Speed underwater), so walking stays 0 and the special speeds move with what changes that one (it was counted twice).
    const cant = !ride && !sp.walk;
    const walkNow = cant ? 0 : Math.max(0, now - fold);
    if (m === 'walk' || m === 'crawl' || m === 'jump') return walkNow;
    if (!sp[m] || now <= 0) return 0;
    // The folded Fly Speed is not added on top of Speed again: 60 ft, less only what lowers Speed (conditions, armor, a heavy load),
    // plus what a spell adds to Speed (Longstrider: 70 ft), as effSpeed counts it.
    const sf = m === 'fly' ? ff : 0, add = sf ? (S.effects || []).reduce((t, e) => t + (parseInt(e && e.mods && e.mods.speedBonus) || 0), 0) : 0;
    if (sf) return Math.max(0, sp.fly + add + Math.min(0, now - (Math.max(sp.walk, sf) + add)));
    return Math.max(0, sp[m] + (cant ? now - sheetRulesSpeed() : walkNow - sp.walk));
  }
  const dashes = () => (B.turn().dashes || 0);
  // Feet of movement the active character has left in a mode (Infinity outside combat).
  function pcLeft(m) { if (!S.combat.active) return Infinity; return Math.max(0, pcSpeed(m) * (1 + dashes()) - B.turn().move); }
  T.left = m => pcLeft(m || T.mode());
  // For the movement bar: what is left and the whole budget in the current mode (null when the map is off).
  T.budget = () => { if (!M.on() || !S.combat.active || !tok(String(P.activeId))) return null; const m = T.mode(); return { left: pcLeft(m), total: pcSpeed(m) * (1 + dashes()), mode: m }; };
  let mode = 'walk';                             // walk | fly | jump (the active character's choice; Prone always crawls, and a hero who can't walk but can fly flies)
  T.mode = () => {
    const k = String(P.activeId);
    if (mode === 'fly' && !memberSpeeds(k).fly) mode = 'walk';
    if (has(k, 'prone') && !riding(k)) return 'crawl';
    // it can't walk (nor swim or climb, which Walk mode does): Fly is its way to move
    if (mode === 'walk' && !riding(k) && !typedSpeeds(k).walk) { const sp = memberSpeeds(k); if (sp.fly && !sp.walk && !sp.swim && !sp.climb) return 'fly'; }
    return mode;
  };
  T.setMode = v => { mode = ['walk', 'fly', 'jump'].includes(v) ? v : 'walk'; I.rebuild(); B.render(); };
  // Long Jump and High Jump distances for the character on screen (SRD: Strength score / 3 + Strength modifier; half without a 10 ft run-up).
  function jump() {
    const str = parseInt($('statStr').value) || 10, modS = Math.floor((str - 10) / 2);
    const ran = !S.combat.active || (B.turn().move || 0) >= 10;
    const long = ran ? str : Math.floor(str / 2), high = Math.max(0, ran ? 3 + modS : Math.floor((3 + modS) / 2));
    return { long, high, ran };
  }
  T.jump = jump;

  // ---------- step costs ----------
  // One orthogonal step out of square x,y: nothing in the way?
  function cross(x, y, dx, dy) {
    const nx = x + dx, ny = y + dy;
    if (wallAt(nx, ny)) return false;
    if (dx === 1) return !edge(nx, y, 'v'); if (dx === -1) return !edge(x, y, 'v');
    if (dy === 1) return !edge(x, ny, 'h'); return !edge(x, y, 'h');
  }
  // A step in any of the 8 directions. Diagonals can't cut the corner of a wall.
  function open(x, y, dx, dy) {
    if (!dx || !dy) return cross(x, y, dx, dy);
    return !wallAt(x + dx, y + dy) && cross(x, y, dx, 0) && cross(x + dx, y, 0, dy) && cross(x, y, 0, dy) && cross(x, y + dy, dx, 0);
  }
  T.open = open;
  // Who is moving and how: { key, size, rank, z, mode, air, swim, others[] }
  function mover(key, md) {
    const foe = isFoeKey(key); const sp = foe ? foeSpeeds(foeOf(key)) : memberSpeeds(key);
    let m = md || (foe ? (sp.fly && sp.fly >= sp.walk ? 'fly' : 'walk') : (key === String(P.activeId) ? T.mode() : 'walk'));
    if (m !== 'fly' && has(key, 'prone') && !riding(key)) m = 'crawl';
    const z = zOf(key), size = I.sizeOf(key), rank = sizeRank(key);
    const others = Object.entries(st().tokens).filter(([k]) => k !== key && I.liveKey(k)).map(([k, p]) => {
      const s = I.sizeOf(k), ally = !hostile(key, k), r = sizeRank(k);
      return { k, x: p.x, y: p.y, s, z: p.z || 0, ally, tiny: r === 0, pass: ally || incap(k) || r === 0 || Math.abs(r - rank) >= 2 };
    });
    return { key, size, rank, z, mode: m === 'jump' ? 'walk' : m, air: m === 'fly' || z > 0, swim: sp.swim > 0, others };
  }
  // A step that only a creature one size smaller could take: some square fewer across, inside the footprint, moves freely.
  function squeezeStep(s, x, y, dx, dy) {
    if (s < 2) return false;
    for (let oj = 0; oj < 2; oj++) for (let oi = 0; oi < 2; oi++) {
      let ok = clear(x + oi, y + oj, s - 1);                 // the smaller body starts clear of the walls, and steps clear
      for (let j = 0; j < s - 1 && ok; j++) for (let i = 0; i < s - 1; i++) if (!open(x + oi + i, y + oj + j, dx, dy)) { ok = false; break; }
      if (ok) return true;
    }
    return false;
  }
  // Feet of movement to step from x,y by dx,dy (-1 when blocked).
  function stepCost(mv, x, y, dx, dy) {
    const s = mv.size, nx = x + dx, ny = y + dy, cur = st();
    if (nx < 0 || ny < 0 || nx + s > cur.cols || ny + s > cur.rows) return -1;
    let squeeze = false;
    for (let j = 0; j < s && !squeeze; j++) for (let i = 0; i < s; i++) if (!open(x + i, y + j, dx, dy)) { if (!(squeeze = squeezeStep(s, x, y, dx, dy))) return -1; break; }
    let diff = squeeze, water = false;
    if (!mv.air) for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const t = at(nx + i, ny + j); if (t === 'difficult' || t === 'ice') diff = true; else if (t === 'water') water = true; }
    for (let i = 0; i < mv.others.length; i++) {
      const o = mv.others[i];
      if (nx < o.x + o.s && o.x < nx + s && ny < o.y + o.s && o.y < ny + s && vOverlap(mv.z, s, o.z, o.s)) { if (!o.pass) return -1; if (!o.ally && !o.tiny) diff = true; }
    }
    return SQ + (mv.mode === 'crawl' ? SQ : 0) + (water && !mv.swim ? SQ : 0) + (diff ? SQ : 0);
  }
  const canEnd = (mv, x, y) => !mv.others.some(o => x < o.x + o.s && o.x < x + mv.size && y < o.y + o.s && o.y < y + mv.size && vOverlap(mv.z, mv.size, o.z, o.s));

  // ---------- shortest paths ----------
  let pathCache = {};
  // Dijkstra from where `key` stands. Returns { ft(x,y), pathTo(x,y) -> [{x,y,ft}], cells() }.
  // Among equally short ways it prefers the one that leaves fewer foes' reach (fewer Opportunity Attacks).
  function search(key, md) {
    fresh();
    const ck = key + '|' + (md || '');
    if (pathCache[ck]) return pathCache[ck];
    const cur = st(), cols = cur.cols, rows = cur.rows, p0 = tok(key), mv = mover(key, md);
    const N = cols * rows, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const threats = window.Reactions && Reactions.threats ? Reactions.threats(key) : [];
    const leaves = (x, y, nx, ny) => { let n = 0; for (let i = 0; i < threats.length; i++) { const t = threats[i]; if (T.gapAt(t.key, key, x, y) <= t.reach && T.gapAt(t.key, key, nx, ny) > t.reach) n++; } return n; };
    const heap = []; const push = (pr, i) => { heap.push([pr, i]); let c = heap.length - 1; while (c > 0) { const pa = (c - 1) >> 1; if (heap[pa][0] <= heap[c][0]) break; [heap[pa], heap[c]] = [heap[c], heap[pa]]; c = pa; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    let s0 = -1;
    const out = { mv, ft: (x, y) => { if (x < 0 || y < 0 || x >= cols || y >= rows) return Infinity; const v = g[y * cols + x]; return v === Infinity ? Infinity : Math.floor(v / 1000); },
      pathTo: (x, y) => { const path = []; let i = y * cols + x; if (g[i] === Infinity) return null; while (i !== -1 && !(i === s0)) { path.push({ x: i % cols, y: Math.floor(i / cols), ft: Math.floor(g[i] / 1000) }); i = prev[i]; } return path.reverse(); },
      cells: () => { const list = []; for (let i = 0; i < N; i++) if (g[i] !== Infinity) list.push({ x: i % cols, y: Math.floor(i / cols), ft: Math.floor(g[i] / 1000) }); return list; } };
    if (!p0) return (pathCache[ck] = out);
    s0 = p0.y * cols + p0.x; g[s0] = 0; push(0, s0);
    while (heap.length) {
      const [pr, i] = pop(); if (done[i]) continue; done[i] = 1;
      const x = i % cols, y = Math.floor(i / cols);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const c = stepCost(mv, x, y, dx, dy); if (c < 0) continue;
        const j = (y + dy) * cols + (x + dx); if (done[j]) continue;
        const ng = pr + c * 1000 + (threats.length ? leaves(x, y, x + dx, y + dy) : 0) + (dx && dy ? 0.001 : 0);   // straight steps win ties
        if (ng < g[j]) { g[j] = ng; prev[j] = i; push(ng, j); }
      }
    }
    return (pathCache[ck] = out);
  }
  T.search = (x, md) => search(keyOf(x), md);
  // Cheapest way for `mover` to stand where `target` is within gapFt and not behind Total Cover.
  // Returns { cost, path, x, y } (path [] when it is already there) or null.
  function reachPlan(km, kt, gapFt, md) {
    const p = tok(km), t = tok(kt); if (!p || !t) return null;
    const sm = I.sizeOf(km), stz = I.sizeOf(kt), tz = t.z || 0, mz = p.z || 0;
    const ok = (x, y) => gap(x, y, sm, mz, t.x, t.y, stz, tz) <= gapFt && coverBetween(x, y, sm, t.x, t.y, stz, []) !== 'total';
    if (ok(p.x, p.y)) return { cost: 0, path: [], x: p.x, y: p.y };
    const sr = search(km, md);
    const cand = sr.cells().filter(c => gap(c.x, c.y, sm, mz, t.x, t.y, stz, tz) <= gapFt && canEnd(sr.mv, c.x, c.y)).sort((a, b) => a.ft - b.ft);
    for (const c of cand) if (coverBetween(c.x, c.y, sm, t.x, t.y, stz, []) !== 'total') return { cost: c.ft, path: sr.pathTo(c.x, c.y), x: c.x, y: c.y };
    return null;
  }
  T.reachPlan = (m, t, gapFt, md) => reachPlan(keyOf(m), keyOf(t), gapFt, md);
  // Feet of movement `mover` needs before it can reach `target` with something that reaches gapFt (Infinity: no way).
  T.need = (m, t, gapFt) => { const r = reachPlan(keyOf(m), keyOf(t), gapFt); return r ? r.cost : Infinity; };
  // The part of a path a budget pays for, ending on a square the mover can stop in.
  function cut(km, path, budget) {
    const mv = mover(km); let n = 0; while (n < path.length && path[n].ft <= budget) n++;
    while (n > 0 && !canEnd(mv, path[n - 1].x, path[n - 1].y)) n--;
    return path.slice(0, n);
  }
  T.cut = (m, path, budget) => cut(keyOf(m), path, budget);
  // No way to a square that reaches: head for the closest square to the target that can be walked to.
  function towardPlan(km, kt, budget) {
    const p = tok(km), t = tok(kt); if (!p || !t) return [];
    const sm = I.sizeOf(km), stz = I.sizeOf(kt), sr = search(km);
    const here = gap(p.x, p.y, sm, p.z || 0, t.x, t.y, stz, t.z || 0);
    const best = sr.cells().filter(c => c.ft <= budget && canEnd(sr.mv, c.x, c.y)).map(c => ({ c, d: gap(c.x, c.y, sm, p.z || 0, t.x, t.y, stz, t.z || 0) })).filter(o => o.d < here).sort((a, b) => a.d - b.d || a.c.ft - b.c.ft)[0];
    return best ? sr.pathTo(best.c.x, best.c.y) : [];
  }
  T.towardPlan = (m, t, budget) => towardPlan(keyOf(m), keyOf(t), budget);

  // ---------- moving a token along a path ----------
  // Steps through the path. Before each step the reactions file may roll Opportunity Attacks (js/reactions.js);
  // a prompt for a Player character pauses the move and picks it up again afterwards.
  // done(feetSpent, arrived) is called once the move is over.
  T.go = (who, path, done, opt = {}) => {
    const key = keyOf(who), p = tok(key); let spent = 0, i = 0;
    const R = !opt.noOA && window.Reactions && Reactions.leave ? Reactions : null;
    if (!p || !path || !path.length) { if (done) done(0, true); return; }
    const sx = p.x, sy = p.y;
    if (R) R.moveStarts(key);
    const run = () => {
      for (; i < path.length; i++) {
        const n = path[i];
        if (R) { const r = R.leave(key, { x: p.x, y: p.y }, n, run); if (r === 'pause') return; if (r === 'stop') break; }
        p.x = n.x; p.y = n.y; spent = n.ft;
        if ((!opt.jump || i === path.length - 1) && slip(key, 'moves onto slippery ice')) { i++; break; }   // a jump only touches its landing square   // shortcut: falling Prone ends the move (the rest of the path was costed standing up)
      }
      if (done) done(spent, i >= path.length);
      dragHeld(key, sx, sy); I.save();
    };
    run();
  };
  // The foes a character holds come along (js/grapple.js): the same step if that square is free, else the free
  // square next to the holder closest to it. No room anywhere: it stays, and the grapple's reach check ends it.
  function dragHeld(key, sx, sy) {
    const p = tok(key); if (isFoeKey(key) || !p || !window.Grapple || !Grapple.held) return;
    const dx = p.x - sx, dy = p.y - sy; if (!dx && !dy) return;
    const sm = I.sizeOf(key), moved = [], stuck = [];
    Grapple.held(key).forEach(e => {
      const k = 'e:' + e.id, f = tok(k); if (!f) return;
      const s = I.sizeOf(k), z = f.z || 0, wx = f.x + dx, wy = f.y + dy;
      const ok = (x, y) => { if (!I.inside(x, y, s) || I.occupied(x, y, s, k, z, true) || gap(x, y, s, z, p.x, p.y, sm, p.z || 0) > SQ) return false; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) if (wallAt(x + a, y + b)) return false; return true; };
      let best = ok(wx, wy) ? { x: wx, y: wy } : null;
      for (let x = p.x - s; !best && x <= p.x + sm; x++) for (let y = p.y - s; y <= p.y + sm; y++) {
        if (ok(x, y) && (!best || Math.max(Math.abs(x - wx), Math.abs(y - wy)) < Math.max(Math.abs(best.x - wx), Math.abs(best.y - wy)))) best = { x, y };
      }
      if (best) { f.x = best.x; f.y = best.y; moved.push(e.name); } else stuck.push(e.name);
    });
    if (moved.length) logMsg(`🤼 ${nameOf(key)} drags ${moved.join(', ')} along.`);
    if (stuck.length) logMsg(`🤼 No room to drag ${stuck.join(', ')} along.`);
  }
  // Walk toward target until it is within stopAt ft (and in view), spending at most maxFt. Returns feet spent.
  M.approach = (moverX, targetX, maxFt, stopAt = 0) => {
    const km = keyOf(moverX), kt = keyOf(targetX); if (!tok(km) || !tok(kt)) return 0;
    const plan = reachPlan(km, kt, Math.max(stopAt, SQ));
    const path = plan ? cut(km, plan.path, maxFt) : towardPlan(km, kt, maxFt);
    let spent = 0; T.go(km, path, n => { spent = n; });
    if (spent) M.update();
    return spent;
  };
  // Step away from the nearest foes. Returns feet spent. With keep (a stalking foe, js/range.js) it goes only as far as keep ft from
  // every hero who is up, or circles when it is already there; no square on the way is closer to them than where it starts.
  M.retreat = (moverX, maxFt, keep) => {
    const km = keyOf(moverX), p = tok(km); if (!p) return 0;
    const foes = Object.keys(st().tokens).filter(k => I.liveKey(k) && hostile(km, k) && (!keep || isFoeKey(k) || memberUp(memberById(k)))); if (!foes.length) return 0;
    const near = (x, y) => Math.min(...foes.map(k => T.gapAt(k, km, x, y)));
    const sr = search(km), here = near(p.x, p.y);
    const cells = sr.cells().filter(c => c.ft > 0 && c.ft <= maxFt && canEnd(sr.mv, c.x, c.y)).map(c => ({ c, d: near(c.x, c.y) }));
    const away = cells.filter(o => o.d > here).sort((a, b) => b.d - a.d || a.c.ft - b.c.ft);
    const far = away.filter(o => o.d >= keep).sort((a, b) => a.d - b.d || a.c.ft - b.c.ft);
    const stalk = () => (here < keep ? [...far, ...away.filter(o => o.d < keep)] : cells.filter(o => o.d === here).sort((a, b) => b.c.ft - a.c.ft)).find(o => sr.pathTo(o.c.x, o.c.y).every(q => near(q.x, q.y) >= here));
    const best = keep ? stalk() : away[0];
    if (!best) return 0;
    let spent = 0; T.go(km, sr.pathTo(best.c.x, best.c.y), n => { spent = n; });
    if (spent) M.update();
    return spent;
  };
  // Forced movement straight away from `from` (no Opportunity Attacks, terrain costs nothing). Stops at walls and creatures.
  M.pushAway = (targetX, fromX, maxFt) => {
    const kt = keyOf(targetX), kf = keyOf(fromX), p = tok(kt), f = tok(kf); if (!p || !f) return 0;
    const s = I.sizeOf(kt), mv = mover(kt, 'fly'); let moved = 0;
    while (moved + SQ <= maxFt) {
      const here = T.gapAt(kf, kt, p.x, p.y); let best = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = p.x + dx, ny = p.y + dy;
        if (stepCost(mv, p.x, p.y, dx, dy) < 0 || !canEnd(mv, nx, ny) || T.solid(nx, ny, s)) continue;
        const d = T.gapAt(kf, kt, nx, ny);
        if (d > here && (!best || d > best.d)) best = { x: nx, y: ny, d };
      }
      if (!best) break; p.x = best.x; p.y = best.y; moved += SQ;
    }
    if (moved) { I.save(); M.update(); }
    return moved;
  };

  // ---------- dropping a dragged token ----------
  // The squares a straight jump passes over (null when a wall or a creature is in the way).
  function jumpLine(key, x, y) {
    const p = tok(key), mv = mover(key, 'fly'); const n = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)); const path = []; let cx = p.x, cy = p.y;
    for (let i = 1; i <= n; i++) {
      const tx = Math.round(p.x + (x - p.x) * i / n), ty = Math.round(p.y + (y - p.y) * i / n);
      if (stepCost(mv, cx, cy, tx - cx, ty - cy) < 0) return null;
      cx = tx; cy = ty; path.push({ x: cx, y: cy, ft: i * SQ });
    }
    return path;
  }
  // The label under the cursor while a token is dragged.
  T.ruler = (key, x, y) => {
    const p = tok(key); if (!p) return '';
    const cur = st(), s = I.sizeOf(key); if (x < 0 || y < 0 || x + s > cur.cols || y + s > cur.rows) return 'off the map';
    const straight = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) * SQ;
    const own = S.combat.active && key === String(P.activeId) && B.myTurn && B.myTurn();
    const free = M.free && M.free();
    if (free && (!free.key || free.key === key)) return `${straight} ft · free`;
    if (!own) return `${straight} ft`;
    if (T.mode() === 'jump') { const j = jump(); return `${straight} ft jump (up to ${Math.floor(j.long / SQ) * SQ} ft)`; }
    const ft = search(key).ft(x, y);
    if (ft === Infinity) return 'no way there';
    const left = pcLeft(T.mode());
    return `${ft} ft${ft > straight ? ' (terrain)' : ''}${ft > left ? ` · only ${left} left` : ''}`;
  };
  // map.js calls this when a token is let go on square x,y. ctx { free, own, clearFree }.
  T.drop = (key, x, y, ctx) => {
    const p = tok(key), who = nameOf(key), free = ctx.free;
    const straight = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) * SQ;
    const finish = () => { I.save(); if (typeof saveData === 'function') saveData(); B.render(); return true; };
    if (free && (!free.key || free.key === key)) {
      if (free.ft && straight > free.ft) { logMsg(`🚫 ${free.why} reaches ${free.ft} ft; that square is ${straight} ft away.`); return false; }
      if (free.key && coverBetween(p.x, p.y, I.sizeOf(key), x, y, I.sizeOf(key), []) === 'total') { logMsg(`🚫 ${free.why}: ${who} can't see that square (a wall is in the way).`); return false; }
      p.x = x; p.y = y;
      logMsg(`✨ ${who}: ${free.why}, ${straight} ft (no movement used, no Opportunity Attacks).`);
      ctx.clearFree(); return finish();
    }
    if (!ctx.own) { p.x = x; p.y = y; return finish(); }
    const md = T.mode();
    if (md === 'jump') {
      const j = jump(), max = Math.floor(j.long / SQ) * SQ;
      if (straight > max) { logMsg(`🚫 Long Jump: ${who} can jump ${j.long} ft${j.ran ? '' : ' from a standing start (move 10 ft first for the full distance)'}; that square is ${straight} ft away.`); return false; }
      const left = pcLeft('walk'); if (straight > left) { logMsg(`🚫 Not enough movement: the jump is ${straight} ft and you have ${left} ft left.`); return false; }
      const path = jumpLine(key, x, y); if (!path) { logMsg('🚫 Something is in the way of that jump.'); return false; }
      const landsHard = !zOf(key) && ['difficult', 'ice'].includes(at(x, y));
      T.go(key, path, spent => {
        B.turn().move += spent;
        logMsg(`🦘 ${who} makes a Long Jump of ${spent} ft${j.ran ? '' : ' (standing)'}.`);
        if (spent === straight && landsHard && !isOn(S.conditions.prone) && typeof quickRoll === 'function') {   // already slipped on landing ice: no second roll
          const total = quickRoll('dex', false, 'acrobatics');
          if (total < 10) { setCondition('prone', true, 'landing in Difficult Terrain'); logMsg('🛌 Landing in Difficult Terrain: DC 10 Dexterity (Acrobatics) failed, so they land Prone.'); }
          else logMsg('✅ Landing in Difficult Terrain: DC 10 Dexterity (Acrobatics) passed.');
        }
      }, { jump: true });
      mode = 'walk'; I.rebuild(); return finish();
    }
    const sr = search(key), ft = sr.ft(x, y);
    if (ft === Infinity) { logMsg(`🚫 ${who} can't get there: a wall or a creature blocks every way.`); return false; }
    const left = pcLeft(md);
    if (ft > left) { logMsg(`🚫 Not enough movement: that is ${ft} ft${ft > straight ? ' by the shortest way' : ''}${md === 'crawl' ? ' crawling' : md === 'fly' ? ' flying' : ''} and you have ${left} ft left.`); return false; }
    T.go(key, sr.pathTo(x, y), (spent, arrived) => {
      B.turn().move += spent;
      const how = md === 'crawl' ? 'crawls' : md === 'fly' ? 'flies' : 'moves';
      const walked = sr.pathTo(x, y).filter(c => c.ft <= spent).length * SQ;
      logMsg(`👣 ${who} ${how} ${walked} ft${spent > walked ? ` (${spent} ft of movement: ${md === 'crawl' ? 'crawling' : 'Difficult Terrain'})` : ''}${arrived ? '' : ' and stops'}.`);
    });
    return finish();
  };

  // ---------- height, climbing, flying and falling ----------
  // Raise or lower the active character by 5 ft steps on its turn (flying with a Fly Speed, else climbing).
  T.rise = dir => {
    const key = String(P.activeId), p = tok(key); if (!p) return;
    const z = p.z || 0, nz = Math.max(0, z + (dir > 0 ? SQ : -SQ)); if (nz === z) return;
    const own = S.combat.active && B.myTurn && B.myTurn(), sp = memberSpeeds(key), who = nameOf(key);
    if (S.combat.active && !own) { logMsg('🚫 Not your turn.'); return; }
    const fly = sp.fly > 0, m = fly ? 'fly' : sp.climb > 0 ? 'climb' : 'walk';
    const here = !fly && ['difficult', 'ice'].includes(at(p.x, p.y));
    const cost = fly || sp.climb > 0 ? SQ : SQ * 2 + (here ? SQ : 0);                 // climbing costs 1 extra foot per foot without a Climb Speed
    if (own) { const left = pcLeft(m); if (cost > left) { logMsg(`🚫 Not enough movement to ${fly ? 'fly' : 'climb'} ${dir > 0 ? 'up' : 'down'}: ${cost} ft needed, ${left} ft left.`); return; } }
    if (I.occupied(p.x, p.y, I.sizeOf(key), key, nz, true)) { logMsg('🚫 Something is in that space.'); return; }
    if (own && window.Reactions && Reactions.leave) {          // flying or climbing out of a foe's reach provokes too
      Reactions.moveStarts(key);
      if (Reactions.leave(key, { x: p.x, y: p.y, z }, { x: p.x, y: p.y, z: nz }, null) === 'stop') { I.save(); B.render(); return; }
    }
    p.z = nz; if (!p.z) { delete p.z; delete p.flying; } else if (fly) p.flying = true; else delete p.flying;
    if (own) B.turn().move += cost;
    logMsg(`${fly ? '🕊️' : '🧗'} ${who} ${fly ? 'flies' : 'climbs'} ${dir > 0 ? 'up' : 'down'} to ${nz} ft${own ? ` (${cost} ft of movement)` : ''}.`);
    I.save(); I.rebuild(); saveData(); B.render();
  };
  // Set any token's height by hand (a ledge, a hayloft, a flying foe).
  T.setHeight = (x, ft) => { const k = keyOf(x), p = tok(k); if (!p) return; const z = Math.max(0, Math.round((parseInt(ft) || 0) / SQ) * SQ); if (z) p.z = z; else delete p.z; delete p.flying; I.save(); I.rebuild(); B.render(); };
  // A foe's Bludgeoning damage from a fall after its Immunity, Resistance and Vulnerability: { amount, note }.
  // Situations.foeDamage when it is loaded; else the engine's rule with the stat block (lookupMonster) and the foe's own lists.
  function foeFall(e, dmg) {
    try {
      if (window.Situations && Situations.foeDamage) return Situations.foeDamage(e, dmg, 'bludgeoning', {});
      if (window.SRDEngine && SRDEngine.rules && SRDEngine.rules.adjustDamage) {
        let m = null; try { m = (e.monster && SRDEngine.lookupMonster ? SRDEngine.lookupMonster(e.monster) : null) || monsterOf(e); } catch (x) { m = monsterOf(e); }
        const L = k => [].concat((m && m[k]) || [], Array.isArray(e[k]) ? e[k] : []);
        const r = SRDEngine.rules.adjustDamage({ resist: L('resist'), immune: L('immune'), vuln: L('vuln'), conditions: rulesConds(e.conditions || {}), effects: [] }, dmg, 'bludgeoning');
        return { amount: Math.max(0, r.amount), note: r.note || '' };
      }
    } catch (x) { console.warn('Terrain fall damage', x); }
    return { amount: dmg, note: '' };
  }
  T.foeFall = foeFall;
  // ---------- slippery ice (SRD 5.2.1 Environmental Effects) ----------
  // Difficult Terrain; a creature that first moves onto it on a turn, or starts its turn there, makes a DC 10 Dexterity save or
  // falls Prone. One save a turn: moving from ice onto more ice on the same turn is not moving onto it for the first time.
  const onIce = k => { const p = tok(k); if (!p || p.z) return false; const s = I.sizeOf(k); for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) if (at(p.x + i, p.y + j) === 'ice') return true; return false; };
  function slip(k, why) {
    if (!S.combat.active || !onIce(k) || !I.liveKey(k)) return false;
    if (riding(k)) k = String(Mounts.mountOf(k));                     // a rider shares its mount's token: the mount's feet are on the ice (js/mounts.js: its rider then saves to stay on)
    const p = tok(k), mark = S.combat.round + ':' + S.combat.turn; if (p.iceMark === mark) return false; p.iceMark = mark;
    if (has(k, 'prone')) return false;
    const who = nameOf(k); let fell = false;
    if (isFoeKey(k)) {
      const e = foeOf(k); if (!e || !window.Spells || !Spells.enemySave) return false;
      if (window.Situations && Situations.condImmune(e, 'prone')) return false;
      const sv = Spells.enemySave(e, 'dex', 10, 'damage', false);       // 'damage': no Legendary Resistance spent on a slip
      logMsg(`🧊 ${who} ${why}. ${sv.line}`);
      if (!sv.ok) { logMsg(`🛌 ${who} slips and falls **Prone** on the ice.`); e.conditions = e.conditions || {}; e.conditions.prone = { source: 'slippery ice' }; fell = true; }
    } else {
      asMember(k, () => {
        logMsg(`🧊 ${who} ${why}.`);
        fell = !(window.Hazards && Hazards.save ? Hazards.save('dex', 10, 'slippery ice') : quickRoll('dex', true, null, 10) >= 10);
        if (fell) { logMsg(`🛌 ${who} slips and falls **Prone** on the ice.`); setCondition('prone', true, 'slippery ice', null, true); }   // before a rider's save to stay on (js/mounts.js)
      });
    }
    if (typeof renderEnemies === 'function') renderEnemies();
    return fell;
  }
  T.onIce = x => onIce(keyOf(x));
  T.iceStart = x => slip(keyOf(x), 'starts its turn on slippery ice');
  T.airborne = x => { const k = keyOf(x), p = tok(k); return !!(p && p.z && p.flying && I.liveKey(k)); };     // flying above the ground (not climbing): js/hazards.js strong wind
  // A creature falls to the ground: 1d6 Bludgeoning per 10 ft (at most 20d6) and Prone unless it takes no damage.
  T.fall = (x, why) => {
    const k = keyOf(x), p = tok(k); if (!p || !p.z) return 0;
    const ft = p.z, dice = Math.min(20, Math.floor(ft / 10)); delete p.z; delete p.flying;
    const who = nameOf(k); let dmg = 0, text = '';
    if (dice > 0) { const r = rollDice(`${dice}d6`); dmg = r.total; text = r.text; }
    logMsg(`⬇️ **${who} falls ${ft} ft**${why ? ` (${why})` : ''}${dice ? `: ${text} = **${dmg}** Bludgeoning` : ': too short a fall to hurt'}.`);
    if (dmg > 0) {
      // A foe: the same typed path as every other damage to it (js/situations.js foeDamage): its stat block's lists (SRD and pack
      // monsters, through SRDEngine.lookupMonster), hand-typed e.resist/immune/vuln, effects and Petrified. A fall is not magical.
      if (isFoeKey(k)) { const e = foeOf(k); if (e) { const r = foeFall(e, dmg);
        if (r.amount > 0) { logMsg(`${r.note ? `*${r.note}* ` : ''}${damageEnemy(e, r.amount)}`); if (e.hp > 0 && !(window.Situations && Situations.condImmune(e, 'prone'))) { e.conditions = e.conditions || {}; e.conditions.prone = { source: 'fall' }; } }
        else if (r.note) logMsg(`*${r.note}*: no damage from the fall.`); } }
      else {
        asMember(k, () => {
          const inc = window.FX ? FX.incoming([{ amount: dmg, type: 'bludgeoning' }], {}) : null; const take = inc ? inc.total : dmg;
          if (take > 0) { damagePlayer(take, 'the fall'); if (!isOn(S.conditions.prone)) setCondition('prone', true, 'fall', null, true); }
        });
      }
    }
    I.save(); I.rebuild(); saveData(); B.render(); return dmg;
  };
  // Anyone in the air who can no longer fly falls (Prone, Incapacitated or Speed 0, unless it hovers; or no Fly Speed and not on a ledge it climbed to).
  let falling = false;
  T.checkFalls = () => {
    if (falling || !M.on()) return; falling = true;
    try {
      Object.entries(st().tokens).forEach(([k, p]) => {
        if (!p.z || !I.liveKey(k) || !p.flying || riding(k)) return;   // a rider stays up with its mount
        const sp = T.speedsOf(k); if (sp.hover) return;
        const why = has(k, 'prone') ? 'Prone' : incap(k) ? 'Incapacitated' : ['grappled', 'restrained'].some(c => has(k, c)) ? 'Speed 0' : !sp.fly ? 'no Fly Speed any more' : '';
        if (why) { delete p.flying; T.fall(k, why); }
      });
    } finally { falling = false; }
  };

  // ---------- what the map shows ----------
  const pxl = n => n * st().cell * st().zoom;
  let drawn = '', drawnKey = '';
  T.draw = () => {
    const el = document.getElementById('bmTerrain'); if (!el) return;
    const cur = st(), dk = ver + '|' + G().current + '|' + cur.cell + '|' + cur.zoom + '|' + cur.ox + '|' + cur.oy + '|' + cur.cols + '|' + cur.rows;
    if (dk !== drawnKey) {
      const L = x => (cur.ox + x * cur.cell) * cur.zoom, U = y => (cur.oy + y * cur.cell) * cur.zoom;
      drawn = Object.entries(cur.terrain || {}).map(([k, v]) => { const [x, y] = k.split(',').map(Number); if (x >= cur.cols || y >= cur.rows) return '';
        return `<i class="tr-${v}" style="left:${L(x)}px;top:${U(y)}px;width:${pxl(1)}px;height:${pxl(1)}px"></i>`; }).join('') +
        Object.keys(cur.edges || {}).map(k => { const [xs, ys, o] = k.split(','); const x = +xs, y = +ys; if (x > cur.cols || y > cur.rows) return '';
          return `<u class="tr-edge ${o}" style="left:${L(x)}px;top:${U(y)}px;${o === 'v' ? `height:${pxl(1)}px` : `width:${pxl(1)}px`}"></u>`; }).join('');
      drawnKey = dk; el.dataset.k = '';
    }
    if (el.dataset.k !== dk) { el.innerHTML = drawn; el.dataset.k = dk; }
    const mv = document.getElementById('bmMove');
    if (mv) { const h = T.headHTML(); if (mv.dataset.h !== h) { mv.innerHTML = h; mv.dataset.h = h; } }
  };
  // Controls in the map's header: how the active character moves, and its height.
  T.headHTML = () => {
    if (!S.combat.active || !tok(String(P.activeId))) return '';
    const key = String(P.activeId), sp = memberSpeeds(key), md = T.mode(), j = jump(), z = zOf(key);
    const opts = [['walk', `🚶 Walk ${pcSpeed('walk')} ft`]]; if (sp.fly) opts.push(['fly', `🕊️ Fly ${pcSpeed('fly')} ft`]);
    opts.push(['jump', `🦘 Long Jump ${j.long} ft`]);
    const sel = md === 'crawl' ? '<span class="chip chip-bad" title="Prone: your only movement is to crawl (1 extra foot per foot) or to stand up for half your Speed">🛌 Crawling</span>'
      : `<select class="bm-mode" onchange="Terrain.setMode(this.value)" title="How ${esc(nameOf(key))} moves when you drag the token. Long Jump: up to your Strength score in feet after a 10 ft run-up (half from standing), 1 ft of movement per foot. High Jump: ${j.high} ft.">${opts.map(([v, l]) => `<option value="${v}" ${md === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const climb = sp.fly ? 'fly' : 'climb';
    return `<span class="bm-move">${sel}<span class="bm-height" title="Height above the ground. ${sp.fly ? 'Flying uses your Fly Speed.' : sp.climb ? 'Climbing uses your Climb Speed.' : 'Climbing costs 1 extra foot per foot without a Climb Speed.'}">↕ ${z} ft
      <button class="mini-btn ghost" onclick="Terrain.rise(1)" title="${climb === 'fly' ? 'Fly' : 'Climb'} up 5 ft" aria-label="${climb === 'fly' ? 'Fly' : 'Climb'} up 5 ft">▲</button><button class="mini-btn ghost" onclick="Terrain.rise(-1)" title="${climb === 'fly' ? 'Fly' : 'Climb'} down 5 ft" aria-label="${climb === 'fly' ? 'Fly' : 'Climb'} down 5 ft" ${z ? '' : 'disabled'}>▼</button>${z ? `<button class="mini-btn ghost" onclick="Terrain.fall('${key}', 'lets go')" title="Drop to the ground (1d6 Bludgeoning per 10 ft)" aria-label="Drop to the ground">⤓</button>` : ''}</span></span>`;
  };
  // Controls in ⚙️ Set up: the terrain brush, special speeds and heights.
  T.settingsHTML = () => {
    const sp = typedSpeeds(String(P.activeId)), cur = st();
    const any = Object.keys(cur.terrain || {}).length || Object.keys(cur.edges || {}).length;
    const toks = I.tokens().filter(t => cur.tokens[t.key]), prepping = !!(M.prepping && M.prepping());   // 🗺️ Map Prep: no tokens, speeds or heights
    const num = (k, label) => `<label title="${label} Speed of ${esc(nameOf(String(P.activeId)))} in feet (0 = none). Kept in the Speed box on the sheet.">${label} <input type="number" min="0" step="5" value="${sp[k] || 0}" onchange="Terrain.setSpeed('${k}', this.value)"></label>`;
    return `${prepping ? '' : `<label title="Click or drag on the map. Walls block movement and sight and give cover. Wall line: click near a grid line (click again to remove), or drag along one: the wall keeps to that line and turns a corner only when you clearly leave it. Difficult terrain costs double. Deep water costs double without a Swim Speed. Door: click a grid line for a closed door (again to take it away); open, lock or break it in 🚪 Doors.">🧱 Paint terrain <select onchange="Terrain.setBrush(this.value)">${BRUSHES.map(([v, l]) => `<option value="${v}" ${T.brush() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`}
      ${any ? '<button class="mini-btn ghost" onclick="Terrain.clear()">Clear terrain</button>' : ''}${prepping ? '' : `
      <span class="bm-speeds">${num('fly', 'Fly')}${num('climb', 'Climb')}${num('swim', 'Swim')}</span>
      <label title="Height above the ground of a token, in feet: a ledge, a hayloft, a flying creature. Counts toward distance and reach.">↕ Height <select id="bmHeightWho" onchange="document.getElementById('bmHeightFt').value = (BattleMap.state().tokens[this.value] || {}).z || 0">${toks.map(t => `<option value="${esc(t.key)}">${esc(t.name)}${cur.tokens[t.key].z ? ` (${cur.tokens[t.key].z} ft)` : ''}</option>`).join('')}</select>
        <input type="number" id="bmHeightFt" min="0" step="5" value="${toks[0] ? cur.tokens[toks[0].key].z || 0 : 0}" onchange="Terrain.setHeight(document.getElementById('bmHeightWho').value, this.value)">
        <button class="mini-btn ghost" onclick="Terrain.fall(document.getElementById('bmHeightWho').value)" title="This token falls to the ground: 1d6 Bludgeoning per 10 ft, and Prone">⤓ Fall</button></label>`}`;
  };

  // ---------- cover and sight in attack rolls ----------
  // js/range.js builds the context of every attack roll; add the target's cover to it.
  if (window.Range) {
    const pc = Range.pcCtx, fo = Range.foeCtx;
    Range.pcCtx = (t, ...r) => { const o = pc(t, ...r); if (t && S.enemies.includes(t)) { const c = T.cover(String(P.activeId), t); if (c) o.cover = c; } return o; };
    Range.foeCtx = (e, a, mid) => { const o = fo(e, a, mid); if (e) { const c = T.cover(e, String(mid || P.activeId)); if (c) o.cover = c; } return o; };
  }
  // Taking off and landing: a token is "flying" while it is in the air in fly mode.
  const w = (name, fn) => { const o = window[name]; if (typeof o === 'function') window[name] = (...a) => fn(o, a); };
  ['setCondition', 'setEnemyCondition', 'hpChanged'].forEach(n => w(n, (o, a) => { const r = o(...a); try { T.checkFalls(); } catch (e) { console.warn(e); } return r; }));
  // A Concentration spell ends (the Fly spell among them): whoever it kept in the air with no other Fly Speed falls.
  if (window.SpellFX && typeof SpellFX.concEnded === 'function') { const ce = SpellFX.concEnded; SpellFX.concEnded = (...a) => { const r = ce(...a); try { T.checkFalls(); } catch (e) { console.warn(e); } return r; }; }
  // Which spell a save is for: an area that starts at a point is measured from that point (spellArea above).
  w('castSpell', (o, a) => { const was = spellNow; spellNow = (S.spells || []).find(x => x.id === a[0]) || null; try { return o(...a); } finally { spellNow = was; } });
  if (window.Spells && Spells.preview) {
    const pv = Spells.preview;
    Spells.preview = (s, tid) => {
      const was = spellNow; spellNow = s;
      try {
        const p = pv(s, tid);
        if (p && p.kind === 'save' && p.save === 'dex') { const e = S.enemies.find(x => String(x.id) === String(tid)); const c = e ? T.spellCover(String(P.activeId), e, s) : ''; if (T.coverAC(c)) p.why = (p.why ? p.why + ' · ' : '') + `${COVER_SHORT[c]} cover +${T.coverAC(c)}`; }
        return p;
      } finally { spellNow = was; }
    };
  }
  w('switchMember', (o, a) => { const r = o(...a); mode = 'walk'; return r; });
  w('announceTurn', (o, a) => { mode = 'walk'; return o(...a); });
})();
