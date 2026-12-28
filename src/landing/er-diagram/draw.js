// Draws a schema as SVG text. Colours are written into the SVG, so what is saved looks like what is on screen.

import { arrange } from './layout.js';

export const HEAD = 38, ROW = 25, PAD = 24;
const COLOURS = {
  light: { bg: '#ffffff', card: '#ffffff', head: '#f1f5fe', edge: '#d5d9e2', ink: '#0f1115', ink2: '#636873', line: '#8b93a3', pk: '#a85a00', pkbg: '#fff1dc', fk: '#0069eb', fkbg: '#e4f0ff', hot: '#0a7cff', dash: '#aab0bd' },
  dark: { bg: '#0b0d13', card: '#161a24', head: '#1e2637', edge: '#303747', ink: '#f2f3f7', ink2: '#9aa1af', line: '#747d90', pk: '#ffb65c', pkbg: '#3a2a14', fk: '#7db8ff', fkbg: '#17304f', hot: '#5aa8ff', dash: '#596073' },
};
export const FONT = "'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r = n => Math.round(n * 10) / 10;

/** Text width when there is no canvas to measure with (tests). */
const guess = (s, size) => s.length * size * 0.58;

/** The rows of each table and the size of its card. `keysOnly` leaves out columns that are not keys. */
export function cards(tables, { keysOnly = false, measure = guess } = {}) {
  const cut = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  return new Map(tables.map(t => {
    const rows = t.columns.filter(c => !keysOnly || c.pk || c.fk).map(c => ({ ...c, label: cut(c.name, 34), kind: cut(c.type, 20), tags: [c.pk && 'PK', c.fk && 'FK'].filter(Boolean) }));
    const left = rows.some(c => c.tags.length > 1) ? 70 : 42; // where names start: room for one tag or two
    const name = cut(t.name, 38);
    const w = Math.ceil(Math.max(150, measure(name, 14, 600) + 40, ...rows.map(c => left + measure(c.label, 13, 400) + (c.kind ? 18 + measure(c.kind, 12, 400) : 0) + 14)));
    const at = new Map(rows.map((c, i) => [c.name.toLowerCase(), HEAD + ROW * i + ROW / 2 + 3]));
    return [t.key, { t, name, rows, left, w, h: HEAD + rows.length * ROW + (rows.length ? 6 : 0), port: c => at.get((c ?? '').toLowerCase()) ?? HEAD / 2 }];
  }));
}

export { arrange };

/**
 * A line's end: a crow's foot for "many" or a bar for "one", then a ring when there may be none or a second bar.
 * `d` is the way the line leaves the card, 1 or -1. `at` writes a point; u runs along the line, v across it.
 */
function end(at, u, v, d, many, maybe, c) {
  const line = p => `<path d="${p}" fill="none"/>`;
  const bar = n => line(`M${at(u + d * n, v - 6)}L${at(u + d * n, v + 6)}`);
  const [x, y] = at(u + d * (many ? 15.5 : 13), v).split(' ');
  return (many ? line(`M${at(u, v - 6)}L${at(u + d * 11, v)}L${at(u, v + 6)}`) : bar(8))
    + (maybe ? `<circle cx="${x}" cy="${y}" r="4" fill="${c.bg}"/>` : bar(many ? 15 : 13));
}

/** Where each line meets its two cards. Across: at the column's row. Down: spread along the edge, in the order that keeps lines apart. */
function ports(links, card, pos, down) {
  const self = l => l.from === l.to;
  if (!down) return links.map(l => ({ a: card.get(l.from).port(l.fromCols[0]), b: self(l) ? HEAD / 2 : card.get(l.to).port(l.toCols[0]) }));
  const sides = new Map(), out = links.map(() => ({}));
  const mid = k => pos.get(k).x + card.get(k).w / 2;
  links.forEach((l, i) => {
    const under = pos.get(l.from).y >= pos.get(l.to).y + card.get(l.to).h;
    for (const [end, k, other, side] of [['a', l.from, l.to, under ? 't' : 'b'], ['b', l.to, l.from, under || self(l) ? 'b' : 't']]) {
      const id = `${side} ${k}`;
      if (!sides.has(id)) sides.set(id, []);
      sides.get(id).push({ i, end, k, x: mid(other) });
    }
  });
  for (const s of sides.values()) s.sort((p, q) => p.x - q.x || p.i - q.i).forEach((e, n) => { out[e.i][e.end] = card.get(e.k).w * (n + 1) / (s.length + 1); });
  return out;
}

function link(l, i, port, card, pos, via, down, c) {
  // u is the way the layout runs (right, or down), v is across it.
  const at = down ? (u, v) => `${r(v)} ${r(u)}` : (u, v) => `${r(u)} ${r(v)}`;
  const side = k => { const p = pos.get(k), s = card.get(k); return down ? { u: p.y, v: p.x, w: s.h } : { u: p.x, v: p.y, w: s.w }; };
  const a = side(l.from), b = side(l.to);
  const v1 = a.v + port.a, v2 = b.v + port.b;
  let d1 = 1, d2 = 1; // one beside the other: both ends on the same side
  if (a.u >= b.u + b.w) d1 = -1;
  else if (b.u >= a.u + a.w) d2 = -1;
  const u1 = d1 > 0 ? a.u + a.w : a.u, u2 = d2 > 0 ? b.u + b.w : b.u;
  let p = `M${at(u1, v1)}`;
  if (d1 === d2) {
    const out = Math.max(u1, u2) + 44 + (i % 4) * 8;
    p += `C${at(out, v1)} ${at(out, v2)} ${at(u2, v2)}`;
  } else {
    let u = u1, v = v1;
    const to = (nu, nv) => { const m = (nu - u) / 2; p += Math.abs(nv - v) < 0.5 ? `L${at(nu, nv)}` : `C${at(u + m, v)} ${at(nu - m, nv)} ${at(nu, nv)}`; u = nu; v = nv; };
    for (const x of via ?? []) { to(x.x0, x.y); to(x.x1, x.y); }
    to(u2, v2);
  }
  return `<g class="l" data-a="${esc(l.from)}" data-b="${esc(l.to)}" stroke="${c.line}" stroke-width="1.5"><path d="${p}" fill="none"/>${end(at, u1, v1, d1, !l.one, true, c)}${end(at, u2, v2, d2, l.both, l.optional, c)}</g>`;
}

function table({ t, name, rows, left, w, h }, p, c) {
  const dash = t.missing ? ` stroke-dasharray="5 4"` : '';
  let s = `<g class="t" data-k="${esc(t.key)}" transform="translate(${r(p.x)} ${r(p.y)})"><rect width="${w}" height="${h}" rx="10" fill="${c.card}" stroke="${t.missing ? c.dash : c.edge}"${dash}/>`;
  const body = rows.length ? `M0 ${HEAD}V10a10 10 0 0 1 10-10H${w - 10}a10 10 0 0 1 10 10V${HEAD}z` : `M0 10a10 10 0 0 1 10-10H${w - 10}a10 10 0 0 1 10 10V${h - 10}a10 10 0 0 1-10 10H10a10 10 0 0 1-10-10z`;
  if (!t.missing) s += `<path d="${body}" fill="${c.head}"/><path d="M0 ${HEAD}H${w}" stroke="${c.edge}"/><rect width="${w}" height="${h}" rx="10" fill="none" stroke="${c.edge}"/>`;
  s += `<text x="14" y="${HEAD / 2 + 5}" font-size="14" font-weight="600" fill="${t.missing ? c.ink2 : c.ink}">${esc(name)}</text>`;
  rows.forEach((k, i) => {
    const y = HEAD + ROW * i + ROW / 2 + 3;
    k.tags.forEach((tag, j) => {
      const pk = tag === 'PK', x = 10 + j * 28;
      s += `<rect x="${x}" y="${y - 8}" width="24" height="16" rx="5" fill="${pk ? c.pkbg : c.fkbg}"/><text x="${x + 12}" y="${y + 3.6}" font-size="10" font-weight="600" text-anchor="middle" fill="${pk ? c.pk : c.fk}">${tag}</text>`;
    });
    s += `<text x="${left}" y="${y + 4.5}" font-size="13" fill="${c.ink}">${esc(k.label)}</text>`;
    if (k.kind) s += `<text x="${w - 14}" y="${y + 4.5}" font-size="12" text-anchor="end" fill="${c.ink2}">${esc(k.kind)}</text>`;
  });
  return `${s}</g>`;
}

/** The box around every card, with room for the loops on the right. */
export function box(card, pos) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [k, p] of pos) { const s = card.get(k); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + s.w); y1 = Math.max(y1, p.y + s.h); }
  return pos.size ? { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + PAD * 2, h: y1 - y0 + PAD * 2 } : { x: 0, y: 0, w: 0, h: 0 };
}

/** What goes inside the <svg>: lines first, cards over them. */
export function draw(schema, card, { pos, via, down }, theme = 'light') {
  const c = COLOURS[theme], port = ports(schema.links, card, pos, down);
  return `<g stroke-linecap="round">${schema.links.map((l, i) => link(l, i, port[i], card, pos, via[i], down, c)).join('')}</g><g font-family="${FONT}">${schema.tables.map(t => table(card.get(t.key), pos.get(t.key), c)).join('')}</g>`;
}

/** A whole SVG file. `credit` is a small line under the diagram; `css` holds the font. */
export function file(schema, card, placed, { theme = 'light', credit = '', css = '' } = {}) {
  const c = COLOURS[theme], b = box(card, placed.pos);
  const loops = !placed.down && schema.links.some(l => l.from === l.to) ? 60 : 0;
  const w = Math.max(b.w + loops, 260), h = b.h + (credit ? 22 : 0);
  return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${b.x} ${b.y} ${w} ${h}">${css ? `<style>${css}</style>` : ''}<rect x="${b.x}" y="${b.y}" width="${w}" height="${h}" fill="${c.bg}"/>${draw(schema, card, placed, theme)}${credit ? `<text x="${b.x + w - PAD}" y="${b.y + h - 14}" font-family="${FONT}" font-size="11" text-anchor="end" fill="${c.ink2}">${esc(credit)}</text>` : ''}</svg>` };
}
