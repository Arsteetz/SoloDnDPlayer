// Square brushes on a fast drag (js/map.js paintAt): the wall, difficult terrain, deep water, erase and light brushes
// paint every square the pointer's path crosses, not only the square under each pointer event.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { errs.push('DIALOG ' + d.message().slice(0, 60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };
  await ev(() => { showTab('play'); $('charName').value = 'Brakka'; saveNow(); BattleMap.toggle(); BattleMap.set('zoom', 0.5); });   // half size: the whole 30 x 20 grid is on screen, nothing to scroll
  await settled(p);
  const geo = () => ev(() => { const r = document.getElementById('bmBoard').getBoundingClientRect(), st = BattleMap.state(); return { x: r.left, y: r.top, cell: st.cell * st.zoom }; });
  const at = async (cx, cy) => { const g = await geo(); return [g.x + cx * g.cell, g.y + cy * g.cell]; };
  // steps = 1: one pointer event per leg, the fastest drag there is
  const drag = async (pts, steps = 1) => { let [x, y] = await at(...pts[0]); await p.mouse.move(x, y); await p.mouse.down(); for (const q of pts.slice(1)) { [x, y] = await at(...q); await p.mouse.move(x, y, { steps }); } await p.mouse.up(); await settled(p); };
  const terr = v => ev(v => Object.entries(BattleMap.state().terrain || {}).filter(e => e[1] === v).map(e => e[0]).sort().join(' '), v);
  const light = () => ev(() => Object.entries(BattleMap.state().light || {}).map(e => e[0] + '=' + e[1]).sort().join(' '));
  const row = (y, a, z) => { const o = []; for (let x = a; x <= z; x++) o.push(x + ',' + y); return o.sort().join(' '); };
  const col = (x, a, z) => { const o = []; for (let y = a; y <= z; y++) o.push(x + ',' + y); return o.sort().join(' '); };
  // park the token out of the way (a wall can't be painted under a token)
  await ev(() => { const st = BattleMap.state(); Object.keys(st.tokens).forEach((k, i) => { st.tokens[k] = { x: 28, y: 18 - i }; }); BattleMap.update(); });
  await ev(() => { BattleMap.toggleSettings(); }); await settled(p);

  // ---------- terrain squares ----------
  await ev(() => Terrain.setBrush('wall')); await settled(p);
  await drag([[3.5, 8.5], [12.5, 8.5]]);
  ok(await terr('wall') === row(8, 3, 12), 'wall brush: a fast drag across a row leaves no gaps', await terr('wall'));
  await ev(() => Terrain.clear());
  await drag([[5.5, 3.5], [5.5, 12.5]]);
  ok(await terr('wall') === col(5, 3, 12), 'wall brush: a fast drag down a column leaves no gaps', await terr('wall'));
  await ev(() => Terrain.clear());
  await drag([[12.5, 8.5], [3.5, 8.5]]);
  ok(await terr('wall') === row(8, 3, 12), 'wall brush: right to left too', await terr('wall'));
  await ev(() => Terrain.clear());
  // a diagonal: every square is joined to the next by a side (no corner-only steps a creature could not tell from a gap)
  await drag([[3.3, 3.6], [11.7, 9.2]]);
  let cells = (await terr('wall')).split(' ').map(k => k.split(',').map(Number));
  const joined = cs => { const set = new Set(cs.map(c => c.join(','))), seen = new Set([cs[0].join(',')]), q = [cs[0]]; while (q.length) { const [x, y] = q.pop(); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const k = (x + dx) + ',' + (y + dy); if (set.has(k) && !seen.has(k)) { seen.add(k); q.push([x + dx, y + dy]); } }); } return seen.size === set.size; };
  ok(cells.length >= 14 && joined(cells) && cells.some(c => c[0] === 3 && c[1] === 3) && cells.some(c => c[0] === 11 && c[1] === 9), 'wall brush: a fast diagonal is one unbroken line from the first square to the last', await terr('wall'));
  ok(cells.every(([x, y]) => { const t = (x + 0.5 - 3.3) / 8.4, ly = 3.6 + t * 5.6; return Math.abs(y + 0.5 - ly) <= 1.2; }), 'and only squares the drag passed through', await terr('wall'));
  await ev(() => Terrain.clear());
  // a corner: two legs
  await drag([[4.5, 14.5], [9.5, 14.5], [9.5, 10.5]]);
  ok(await terr('wall') === (row(14, 4, 9) + ' ' + col(9, 10, 13)).split(' ').sort().join(' '), 'wall brush: an L in two fast legs', await terr('wall'));
  await ev(() => Terrain.clear());
  // a slow drag is as before
  await drag([[3.5, 8.5], [12.5, 8.5]], 30);
  ok(await terr('wall') === row(8, 3, 12), 'wall brush: a slow drag paints the same row', await terr('wall'));
  // a click paints one square; two separate clicks are not joined by a line
  await ev(() => Terrain.clear());
  let [cx, cy] = await at(4.5, 4.5); await p.mouse.click(cx, cy); await settled(p);
  [cx, cy] = await at(10.5, 4.5); await p.mouse.click(cx, cy); await settled(p);
  ok(await terr('wall') === '10,4 4,4', 'two clicks paint two squares, nothing in between', await terr('wall'));
  // moving the mouse with no button down, then a new drag: the new stroke starts where it is pressed
  await ev(() => Terrain.clear());
  await drag([[3.5, 2.5], [5.5, 2.5]]); await drag([[15.5, 12.5], [17.5, 12.5]]);
  ok(await terr('wall') === (row(2, 3, 5) + ' ' + row(12, 15, 17)).split(' ').sort().join(' '), 'two strokes are not joined to each other', await terr('wall'));
  // off the edge of the board and back: paints up to the edge, no error
  await ev(() => Terrain.clear());
  await drag([[2.5, 5.5], [-3.5, 5.5]]);
  ok(await terr('wall') === row(5, 0, 2), 'a drag that leaves the board paints up to its edge', await terr('wall'));
  // a wall is still not painted under a token, but the squares on both sides are
  await ev(() => { Terrain.clear(); const st = BattleMap.state(); st.tokens[String(P.activeId)] = { x: 8, y: 16 }; BattleMap.update(); });
  await drag([[5.5, 16.5], [11.5, 16.5]]);
  ok(await terr('wall') === '10,16 11,16 5,16 6,16 7,16 9,16', 'a fast wall drag skips only the square a token stands in', await terr('wall'));
  await ev(() => { const st = BattleMap.state(); st.tokens[String(P.activeId)] = { x: 28, y: 18 }; Terrain.clear(); });

  await ev(() => Terrain.setBrush('difficult')); await settled(p);
  await drag([[3.5, 8.5], [12.5, 8.5]]);
  ok(await terr('difficult') === row(8, 3, 12), 'difficult terrain brush: a fast drag leaves no gaps', await terr('difficult'));
  await ev(() => Terrain.setBrush('water')); await settled(p);
  await drag([[3.5, 10.5], [12.5, 10.5]]);
  ok(await terr('water') === row(10, 3, 12) && await terr('difficult') === row(8, 3, 12), 'deep water brush: a fast drag leaves no gaps', await terr('water'));
  // erase: squares along the path go; a wall line beside the path stays, one under the pointer goes (as before)
  await ev(() => { Terrain.setEdge(6, 8, 'h', true); Terrain.setEdge(6, 9, 'h', true); Terrain.setEdge(20, 5, 'v', true); BattleMap.update(); });
  await ev(() => Terrain.setBrush('erase')); await settled(p);
  await drag([[3.5, 8.5], [12.5, 8.5]]);
  ok(await terr('difficult') === '' && await terr('water') === row(10, 3, 12), 'erase brush: a fast drag clears every square on its path and nothing else', await terr('difficult'));
  ok(await ev(() => Object.keys(BattleMap.state().edges).sort().join(' ')) === '20,5,v 6,8,h 6,9,h', 'erase brush: wall lines the drag only passed by are kept', await ev(() => Object.keys(BattleMap.state().edges).sort().join(' ')));
  // ...and a fast drag across wall lines takes them, as a slow one does
  await ev(() => { Terrain.setEdge(22, 12, 'v', true); Terrain.setEdge(24, 12, 'v', true); Terrain.setEdge(23, 14, 'h', true); BattleMap.update(); });
  await drag([[20.5, 12.5], [26.5, 12.5]]);
  ok(await ev(() => Object.keys(BattleMap.state().edges).sort().join(' ')) === '20,5,v 23,14,h 6,8,h 6,9,h', 'erase brush: a fast drag takes the wall lines it crosses, not the ones it misses', await ev(() => Object.keys(BattleMap.state().edges).sort().join(' ')));
  [cx, cy] = await at(20.05, 5.5); await p.mouse.click(cx, cy); await settled(p);
  ok(await ev(() => !BattleMap.state().edges['20,5,v']), 'erase brush: a click on a wall line still removes it');
  // the wall line brush is untouched by this change
  await ev(() => { Terrain.clear(); Terrain.setBrush('edge'); }); await settled(p);
  await drag([[3.5, 8.05], [12.5, 8.0]], 2);
  ok(await ev(() => Object.keys(BattleMap.state().edges).sort().join(' ')) === [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(x => x + ',8,h').sort().join(' ') && await terr('wall') === '', 'wall line brush: still one straight line, no squares', await ev(() => Object.keys(BattleMap.state().edges).sort().join(' ')));
  await ev(() => Terrain.clear());

  // ---------- light ----------
  await ev(() => BattleMap.setBrush('dark')); await settled(p);
  await drag([[3.5, 8.5], [12.5, 8.5]]);
  ok(await light() === row(8, 3, 12).split(' ').map(k => k + '=dark').join(' '), 'light brush: a fast drag leaves no gaps', await light());
  await ev(() => BattleMap.setBrush('dim')); await settled(p);
  await drag([[5.5, 6.5], [5.5, 10.5]]);
  ok(await ev(() => [6, 7, 8, 9, 10].every(y => BattleMap.state().light['5,' + y] === 'dim') && BattleMap.state().light['6,8'] === 'dark'), 'light brush: a fast drag down repaints the square it crosses', await light());
  await ev(() => BattleMap.setBrush('clear')); await settled(p);
  await drag([[2.5, 8.5], [13.5, 8.5]]);
  ok(await light() === '5,10=dim 5,6=dim 5,7=dim 5,9=dim', 'light eraser: a fast drag clears every square on its path', await light());
  ok(await ev(() => document.querySelectorAll('#bmLight i').length) === 4, 'the map shows what was painted', await ev(() => document.querySelectorAll('#bmLight i').length));

  // ---------- a cancelled pointer ends the stroke ----------
  await ev(() => { Terrain.clear(); Terrain.setBrush('wall'); }); await settled(p);
  const cancel = type => ev(type => document.getElementById('bmBoard').dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', bubbles: true })), type);
  for (const type of ['pointercancel']) {
    await ev(() => Terrain.clear());
    let [x, y] = await at(3.5, 18.5); await p.mouse.move(x, y); await p.mouse.down(); [x, y] = await at(6.5, 18.5); await p.mouse.move(x, y);
    await cancel(type);
    [x, y] = await at(12.5, 18.5); await p.mouse.move(x, y, { steps: 4 }); await settled(p);
    ok(await terr('wall') === row(18, 3, 6), `${type} ends the stroke: moving on paints nothing more, what was painted stays`, await terr('wall'));
    ok(await ev(() => !!(JSON.parse(localStorage.getItem('soloDndMap')).maps[BattleMap.all().current].terrain || {})['6,18']), `${type}: the part already painted is saved`);
    await p.mouse.up(); await settled(p);
    await drag([[3.5, 17.5], [6.5, 17.5]]);
    ok(await terr('wall') === (row(18, 3, 6) + ' ' + row(17, 3, 6)).split(' ').sort().join(' '), `${type}: the next stroke paints normally and is not joined to the cancelled one`, await terr('wall'));
  }
  // losing pointer capture is not a cancel: a touch loses it whenever the square under the finger is redrawn
  await ev(() => Terrain.clear());
  { let [x, y] = await at(3.5, 18.5); await p.mouse.move(x, y); await p.mouse.down(); await cancel('lostpointercapture');
    [x, y] = await at(8.5, 18.5); await p.mouse.move(x, y); await p.mouse.up(); await settled(p); }
  ok(await terr('wall') === row(18, 3, 8), 'losing pointer capture leaves the stroke going', await terr('wall'));
  // a real touch drag paints the whole row
  await ev(() => Terrain.clear());
  { const cdp = await p.target().createCDPSession(); const g = await geo(); const pt = (cx, cy) => ({ x: Math.round(g.x + cx * g.cell), y: Math.round(g.y + cy * g.cell) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(3.5, 15.5)] });
    for (const cx of [4.5, 5.5, 7.5, 10.5]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(cx, 15.5)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await settled(p); }
  ok(await terr('wall') === row(15, 3, 10), 'a touch drag paints every square of its path', await terr('wall'));
  // another pointer's cancel does not end this stroke
  await ev(() => Terrain.clear());
  { let [x, y] = await at(3.5, 18.5); await p.mouse.move(x, y); await p.mouse.down();
    await ev(() => document.getElementById('bmBoard').dispatchEvent(new PointerEvent('pointercancel', { pointerId: 77, bubbles: true })));
    [x, y] = await at(8.5, 18.5); await p.mouse.move(x, y); await p.mouse.up(); await settled(p); }
  ok(await terr('wall') === row(18, 3, 8), "another pointer's cancel leaves the stroke going", await terr('wall'));
  await ev(() => { Terrain.clear(); Terrain.setBrush(''); }); await settled(p);
  // a cancelled token drag: the token goes back, and the map redraws again afterwards
  { const k = await ev(() => String(P.activeId)); const t0 = await ev(k => { const t = BattleMap.state().tokens[k]; return [t.x, t.y]; }, k);
    let [x, y] = await at(t0[0] + 0.5, t0[1] + 0.5); await p.mouse.move(x, y); await p.mouse.down(); [x, y] = await at(t0[0] - 3.5, t0[1] + 0.5); await p.mouse.move(x, y, { steps: 4 });
    await ev(k => document.querySelector(`.bm-tok[data-key="${k}"]`).dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })), k); await settled(p);
    await p.mouse.up(); await settled(p);
    ok(await ev(k => { const t = BattleMap.state().tokens[k]; return [t.x, t.y].join(); }, k) === t0.join() && await ev(() => !document.querySelector('.bm-tok.drag') && document.getElementById('bmRuler').style.display === 'none'), 'a cancelled token drag puts the token back and hides the ruler');
    ok(await ev(k => { const st = BattleMap.state(); st.tokens[k] = { x: 20, y: 10 }; BattleMap.update(); const el = document.querySelector(`.bm-tok[data-key="${k}"]`); const want = (st.ox + 20 * st.cell) * st.zoom; st.tokens[k] = { x: 28, y: 18 }; const hit = Math.abs(parseFloat(el.style.left) - want) < 1; BattleMap.update(); return hit; }, k), 'and the map redraws tokens again afterwards');
    await drag([[t0[0] + 0.5, t0[1] + 0.5], [t0[0] - 1.5, t0[1] + 0.5]], 6);
    ok(await ev(k => BattleMap.state().tokens[k].x, k) === t0[0] - 2, 'the next token drag works', await ev(k => JSON.stringify(BattleMap.state().tokens[k]), k));
    { const cdp = await p.target().createCDPSession(); const g = await geo(); const pt = (cx, cy) => ({ x: Math.round(g.x + cx * g.cell), y: Math.round(g.y + cy * g.cell) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(26.5, 18.5)] });
      for (const cx of [25.5, 24.5, 23.5]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(cx, 18.5)] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await settled(p); }
    ok(await ev(k => BattleMap.state().tokens[k].x, k) === 23, 'a touch drag still moves a token', await ev(k => JSON.stringify(BattleMap.state().tokens[k]), k));
    await ev(k => { BattleMap.state().tokens[k] = { x: 28, y: 18 }; BattleMap.update(); }, k); }
  await ev(() => BattleMap.setBrush('clear')); await settled(p);

  // ---------- kept ----------
  await ev(() => { Terrain.setBrush('wall'); }); await settled(p);
  await drag([[20.5, 3.5], [24.5, 3.5]]);
  await ev(() => [...document.querySelectorAll('.bm-head button')].find(x => x.textContent === 'Done').click());
  await settled(p); await p.reload(); await settled(p);
  ok(await terr('wall') === row(3, 20, 24) && await light() === '5,10=dim 5,6=dim 5,7=dim 5,9=dim', 'a fast stroke is saved and still there after a reload', await terr('wall'));
  // brushes off: a drag moves a token and paints nothing
  ok(await ev(() => !Terrain.brushing() && !BattleMap.all().brush), 'after a reload the brushes are off');
  const before = await ev(() => JSON.stringify([BattleMap.state().terrain, BattleMap.state().light]));
  const tk = await ev(() => { const t = BattleMap.state().tokens[String(P.activeId)]; return [t.x, t.y]; });
  await drag([[tk[0] + 0.5, tk[1] + 0.5], [tk[0] - 2.5, tk[1] + 0.5]], 6);
  ok(await ev(() => JSON.stringify([BattleMap.state().terrain, BattleMap.state().light])) === before && await ev(() => BattleMap.state().tokens[String(P.activeId)].x) === tk[0] - 3, 'with no brush a drag still moves the token and paints nothing', await ev(() => JSON.stringify(BattleMap.state().tokens[String(P.activeId)])));

  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
