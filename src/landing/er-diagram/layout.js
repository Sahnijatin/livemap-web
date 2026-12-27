// Places the tables: parents left of the tables that point at them, few crossings, compact.
// The steps: columns by longest path, a height limit per column, order by neighbours, then heights.
// arrange(sizes, links, aspect, down) -> { pos: Map key -> { x, y }, via: per link, the points a long line passes through, down }
//   sizes: Map key -> { w, h, port(column) }   port: how far down the card a column's row is
//   down: parents above instead of to the left, for tall screens. Lines then leave the top and bottom of a card.

const GAP_X = 92, GAP_Y = 30, LANE = 16, BLOCK = 72;

export function arrange(sizes, links, aspect = 1.6, down = false) {
  if (!down) return { ...place(sizes, links, aspect), down };
  // The same layout with x and y swapped.
  const turned = new Map([...sizes].map(([k, s]) => [k, { w: s.h, h: s.w, port: () => s.w / 2 }]));
  const { pos, via } = place(turned, links, 1 / aspect);
  return { pos: new Map([...pos].map(([k, p]) => [k, { x: p.y, y: p.x }])), via, down };
}

function place(sizes, links, aspect) {
  const nb = new Map([...sizes.keys()].map(k => [k, []]));
  links.forEach(l => { if (l.from !== l.to) { nb.get(l.from).push(l.to); nb.get(l.to).push(l.from); } });
  const seen = new Set(), blocks = [], loose = [];
  for (const k of sizes.keys()) {
    if (seen.has(k)) continue;
    const group = [k];
    seen.add(k);
    for (const x of group) for (const y of nb.get(x)) if (!seen.has(y)) { seen.add(y); group.push(y); }
    if (group.length === 1) loose.push(k);
    else blocks.push(layered(group, sizes, links.map((l, i) => ({ ...l, i })).filter(l => l.from !== l.to && group.includes(l.from)), aspect));
  }
  if (loose.length) blocks.push(columns(loose, sizes, aspect));

  // Blocks go in rows, tallest first.
  const area = blocks.reduce((s, b) => s + (b.w + BLOCK) * (b.h + BLOCK), 0);
  const width = Math.max(...blocks.map(b => b.w), Math.sqrt(area * aspect));
  blocks.sort((a, b) => b.h - a.h);
  const pos = new Map(), via = [];
  let x = 0, y = 0, row = 0;
  for (const b of blocks) {
    if (x && x + b.w > width) { x = 0; y += row + BLOCK; row = 0; }
    for (const [k, p] of b.pos) pos.set(k, { x: Math.round(x + p.x), y: Math.round(y + p.y) });
    for (const [i, ps] of b.via) via[i] = ps.map(p => ({ x0: x + p.x0, x1: x + p.x1, y: y + p.y }));
    x += b.w + BLOCK;
    row = Math.max(row, b.h);
  }
  return { pos, via };
}

/** Tables without links: columns, each table going to the shortest. */
function columns(keys, sizes, aspect) {
  const w = Math.max(...keys.map(k => sizes.get(k).w));
  const area = keys.reduce((s, k) => s + (w + GAP_Y) * (sizes.get(k).h + GAP_Y), 0);
  const n = Math.min(keys.length, Math.max(1, Math.round(Math.sqrt(area * aspect) / (w + GAP_Y))));
  const y = Array(n).fill(0), pos = new Map();
  for (const k of keys) {
    const c = y.indexOf(Math.min(...y));
    pos.set(k, { x: c * (w + GAP_Y), y: y[c] });
    y[c] += sizes.get(k).h + GAP_Y;
  }
  return { pos, via: [], w: n * (w + GAP_Y) - GAP_Y, h: Math.max(...y) - GAP_Y };
}

function layered(keys, sizes, links, aspect) {
  // Edges run parent -> child. An edge that closes a circle is turned around.
  const out = new Map(keys.map(k => [k, []]));
  const edges = links.map(l => ({ a: l.to, b: l.from, l }));
  edges.forEach(e => out.get(e.a).push(e));
  const state = new Map();
  const visit = k => {
    state.set(k, 1);
    for (const e of out.get(k)) {
      if (state.get(e.b) === 1) e.flip = true;
      else if (!state.has(e.b)) visit(e.b);
    }
    state.set(k, 2);
  };
  const fed = new Set(edges.map(e => e.b));
  [...keys].sort((a, b) => fed.has(a) - fed.has(b) || out.get(b).length - out.get(a).length).forEach(k => { if (!state.has(k)) visit(k); });
  edges.forEach(e => { if (e.flip) [e.a, e.b] = [e.b, e.a]; });

  // Columns by longest path, but no column much taller than the shape we want: what doesn't fit moves right.
  const area = keys.reduce((s, k) => s + (sizes.get(k).w + GAP_X) * (sizes.get(k).h + GAP_Y), 0);
  const limit = Math.max(Math.sqrt(area / aspect) * 1.15, ...keys.map(k => sizes.get(k).h));
  const into = new Map(keys.map(k => [k, []])), from = new Map(keys.map(k => [k, []]));
  edges.forEach(e => { into.get(e.b).push(e.a); from.get(e.a).push(e.b); });
  const layer = new Map();
  const left = new Set(keys);
  for (let n = 0; left.size; n++) {
    const ready = [...left].filter(k => into.get(k).every(p => layer.has(p) && layer.get(p) < n));
    // Tables others wait for go first, so the ones moved right are the ends of a chain.
    ready.sort((a, b) => from.get(b).length - from.get(a).length);
    let h = 0;
    for (const k of ready) {
      if (h && h + sizes.get(k).h > limit) continue;
      layer.set(k, n); left.delete(k);
      h += sizes.get(k).h + GAP_Y;
    }
  }
  // A parent with nothing to its left sits next to its first child.
  for (const k of keys) if (!into.get(k).length && from.get(k).length) {
    const to = Math.min(...from.get(k).map(c => layer.get(c))) - 1;
    const h = keys.filter(o => o !== k && layer.get(o) === to).reduce((s, o) => s + sizes.get(o).h + GAP_Y, sizes.get(k).h);
    if (to > layer.get(k) && h <= limit) layer.set(k, to);
  }

  // Columns of cards and, for lines that pass a column, lanes.
  const used = [...new Set(layer.values())].sort((a, b) => a - b);
  const cols = used.map(() => []);
  const node = new Map();
  const add = (id, c, h, w) => { const v = { id, c, h, w, up: [], down: [], y: 0 }; cols[c].push(v); node.set(id, v); return v; };
  keys.forEach(k => add(k, used.indexOf(layer.get(k)), sizes.get(k).h, sizes.get(k).w));
  const lanes = [];
  for (const e of edges) {
    const a = node.get(e.a), b = node.get(e.b);
    const port = (k, end) => sizes.get(k).port((end === 'child' ? e.l.fromCols : e.l.toCols)[0]);
    let prev = a, pp = port(e.a, e.flip ? 'child' : 'parent');
    const mine = [];
    for (let c = a.c + 1; c < b.c; c++) {
      const v = add(`${e.l.i}:${c}`, c, 0, 0);
      prev.down.push({ v, at: pp, to: 0 }); v.up.push({ v: prev, at: 0, to: pp });
      prev = v; pp = 0; mine.push(v);
    }
    const bp = port(e.b, e.flip ? 'parent' : 'child');
    prev.down.push({ v: b, at: pp, to: bp }); b.up.push({ v: prev, at: bp, to: pp });
    lanes.push([e, mine]);
  }

  // Order each column by where its neighbours are, back and forth, and keep the order with the fewest crossings.
  const gap = (a, b) => (a.w && b.w ? GAP_Y : LANE);
  const stack = col => { let y = 0; col.forEach((v, i) => { if (i) y += gap(col[i - 1], v); v.y = y; y += v.h; }); };
  cols.forEach(stack);
  const crossings = () => {
    let n = 0;
    for (const col of cols) {
      const es = col.flatMap(v => v.down.map(d => [v.y + d.at, d.v.y + d.to]));
      for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) n++;
    }
    return n;
  };
  let best = cols.map(c => [...c]), least = crossings();
  const rounds = node.size > 400 ? 6 : 24;
  for (let r = 0; r < rounds && least; r++) {
    const down = r % 2 === 0;
    for (const col of down ? cols : [...cols].reverse()) {
      const want = new Map(col.map(v => {
        const ns = down ? v.up : v.down;
        return [v, ns.length ? ns.reduce((s, n) => s + n.v.y + n.to - n.at, 0) / ns.length + v.h / 2 : v.y + v.h / 2];
      }));
      col.sort((a, b) => want.get(a) - want.get(b));
      stack(col);
    }
    const n = crossings();
    if (n < least) { least = n; best = cols.map(c => [...c]); }
  }
  best.forEach((c, i) => { cols[i] = c; stack(c); });

  // Heights: each card as near its neighbours as the cards around it allow (least squares, order kept).
  for (let r = 0; r < 12; r++) {
    for (const col of r % 2 ? [...cols].reverse() : cols) {
      let off = 0;
      const pools = [];
      col.forEach((v, i) => {
        if (i) off += col[i - 1].h + gap(col[i - 1], v);
        const ns = [...v.up, ...v.down];
        const want = ns.length ? ns.reduce((s, n) => s + n.v.y + n.to - n.at, 0) / ns.length : v.y;
        pools.push({ sum: want - off, n: 1, vs: [[v, off]] });
        while (pools.length > 1 && pools.at(-2).sum / pools.at(-2).n >= pools.at(-1).sum / pools.at(-1).n) {
          const p = pools.pop(), q = pools.at(-1);
          q.sum += p.sum; q.n += p.n; q.vs.push(...p.vs);
        }
      });
      for (const p of pools) for (const [v, o] of p.vs) v.y = p.sum / p.n + o;
    }
  }

  const top = Math.min(...[...node.values()].map(v => v.y));
  const pos = new Map(), xs = [];
  let x = 0, h = 0;
  cols.forEach((col, c) => {
    const w = Math.max(...col.map(v => v.w));
    // More room where many lines run side by side.
    xs[c] = [x, x + w];
    for (const v of col) { v.y -= top; h = Math.max(h, v.y + v.h); if (v.w) pos.set(v.id, { x, y: v.y }); }
    x += w + GAP_X + Math.min(60, 5 * col.reduce((s, v) => s + v.down.length, 0));
  });
  const via = [];
  for (const [e, vs] of lanes) if (vs.length) {
    const ps = vs.map(v => ({ x0: xs[v.c][0], x1: xs[v.c][1], y: v.y }));
    // In the link's own direction: from the table with the key to the one it points at.
    via.push([e.l.i, e.flip ? ps : ps.reverse().map(p => ({ x0: p.x1, x1: p.x0, y: p.y }))]);
  }
  return { pos, via, w: xs.at(-1)[1], h };
}
