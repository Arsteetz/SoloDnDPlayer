// =====================================================================
// ENGINE: DICE + SEEDED RANDOM NUMBERS
// Pure code, no page access. Works in the browser (plain <script>) and in Node.
// The random number generator keeps its whole state in one number, which the
// game saves, so a game can be reloaded and replayed exactly.
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};

  // mulberry32: small, fast, good enough for dice. state is a 32-bit integer.
  function createRng(seed) {
    let state = (typeof seed === 'number' ? seed : hashSeed(String(seed ?? Date.now()))) >>> 0;
    const rng = {
      next() {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      die(sides) { return Math.floor(rng.next() * sides) + 1; },
      getState() { return state; },
      setState(s) { state = s >>> 0; }
    };
    return rng;
  }

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // Parses "2d6+3", "1d20 - 1", "4d6kh3" (keep highest 3), "3" into terms.
  function parseDice(expr) {
    const s = String(expr ?? '0').replace(/\s+/g, '').replace(/[−–]/g, '-').toLowerCase();
    if (!/^[+-]?(\d*d\d+(k[hl]\d+)?|\d+)([+-](\d*d\d+(k[hl]\d+)?|\d+))*$/.test(s)) throw new Error(`Bad dice expression: "${expr}"`);
    const terms = [];
    s.split(/(?=[+-])/).forEach(part => {
      let sign = 1;
      if (part[0] === '+') part = part.slice(1); else if (part[0] === '-') { sign = -1; part = part.slice(1); }
      const m = part.match(/^(\d*)d(\d+)(?:k([hl])(\d+))?$/);
      if (m) terms.push({ sign, count: parseInt(m[1] || '1'), sides: parseInt(m[2]), keep: m[3] ? { which: m[3], n: parseInt(m[4]) } : null });
      else terms.push({ sign, flat: parseInt(part) });
    });
    return terms;
  }

  // Rolls an expression. opts.crit doubles the number of dice (2024 critical hits).
  // Returns { total, rolls: [{sides, results, kept}], flat, text }.
  function rollDice(rng, expr, opts = {}) {
    const terms = parseDice(expr);
    let total = 0, flat = 0; const rolls = []; const bits = [];
    terms.forEach(t => {
      if (t.flat !== undefined) { total += t.sign * t.flat; flat += t.sign * t.flat; if (t.flat) bits.push(`${t.sign < 0 ? '-' : '+'}${t.flat}`); return; }
      const n = opts.crit ? t.count * 2 : t.count;
      const results = []; for (let i = 0; i < n; i++) results.push(rng.die(t.sides));
      let kept = results.slice();
      if (t.keep) kept = results.slice().sort((a, b) => t.keep.which === 'h' ? b - a : a - b).slice(0, t.keep.n);
      const sub = kept.reduce((a, b) => a + b, 0);
      total += t.sign * sub;
      rolls.push({ sides: t.sides, results, kept: t.keep ? kept : undefined, sign: t.sign });
      bits.push(`${t.sign < 0 ? '-' : (bits.length ? '+' : '')}${n}d${t.sides}${t.keep ? 'k' + t.keep.which + t.keep.n : ''}[${results.join(',')}]`);
    });
    return { expr: String(expr), total, rolls, flat, text: bits.join(' ') || '0' };
  }

  // Average of an expression (useful for "take average HP").
  function averageDice(expr) {
    return parseDice(expr).reduce((sum, t) => sum + (t.flat !== undefined ? t.sign * t.flat : t.sign * (t.keep ? t.keep.n : t.count) * (t.sides + 1) / 2), 0);
  }

  E.createRng = createRng;
  E.dice = { parse: parseDice, roll: rollDice, average: averageDice };
})(typeof window !== 'undefined' ? window : globalThis);
