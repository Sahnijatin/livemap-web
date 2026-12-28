// livemap.in/er-diagram-generator: the editor, the picture and the saved files. Nothing typed here is sent anywhere.
import { readSchema, toMermaid } from './schema.js';
import { arrange, box, cards, draw, file } from './draw.js';
import { EXAMPLES } from './examples.js';

const $ = id => document.getElementById(id);
const text = $('sql'), pane = $('pane'), svg = $('svg'), said = $('said'), tool = $('tool');
const KEEP = 'lm-er-diagram';
const CREDIT = 'Made with livemap.in/er-diagram-generator';

let schema = { kind: 'none', tables: [], links: [], notes: [] };
let card = new Map(), placed = { pos: new Map(), via: [], down: false };
let moved = new Map();      // cards the visitor dragged: they stay put while the SQL changes
let view = { x: 0, y: 0, z: 1 };
let keysOnly = false, picked = null, example = 0;
// Anyone can look at the examples. Opening their own diagram, or saving any, needs a free account (../account.js).
const TOOL = 'er-diagram-generator';
const member = () => !!window.Account?.ready();
let locked = false, asked = false, tooBig = false; // asked: they pressed Save on the example

// Counts what was used. Never what was typed.
const count = (name, data) => window.va?.('event', data ? { name, data } : { name });
const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
const ctx = document.createElement('canvas').getContext('2d');
const measure = (s, size, weight) => { ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`; return ctx.measureText(s).width; };

/* ---------- drawing ---------- */

const MIN = 0.05, MAX = 2.5;
const fitOf = p => {
  const b = box(card, p.pos), w = pane.clientWidth, h = pane.clientHeight - (locked ? $('gate').firstElementChild.offsetHeight + 28 : 52); // the buttons, or the account step, sit at the bottom
  const z = Math.min(1.1, w / (b.w || 1), h / (b.h || 1));
  return { z, x: (w - b.w * z) / 2 - b.x * z, y: (h - b.h * z) / 2 - b.y * z };
};

function layOut() {
  card = cards(schema.tables, { keysOnly, measure });
  const aspect = pane.clientWidth / Math.max(1, pane.clientHeight - 52);
  // Parents on the left or parents on top: whichever shows the tables larger.
  const across = arrange(card, schema.links, aspect), down = arrange(card, schema.links, aspect, true);
  placed = fitOf(down).z > fitOf(across).z * 1.1 ? down : across;
  for (const [k, p] of moved) if (placed.pos.has(k)) placed.pos.set(k, p);
  loosen();
}

/** A dragged card's lines run straight to it instead of through their old lanes. */
function loosen() { placed.via = schema.links.map((l, i) => (moved.has(l.from) || moved.has(l.to) ? undefined : placed.via[i])); }

/** Before the account step the names are plain bars: the real shape of the diagram, without its words. */
const bars = s => s.replace(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="(\d+)"([^>]*)>([^<]*)<\/text>/g, (_, x, y, size, rest, words) => {
  const w = Math.max(12, words.length * size * 0.52);
  return `<rect x="${rest.includes('"middle"') ? x - w / 2 : rest.includes('"end"') ? x - w : x}" y="${y - size * 0.7}" width="${w}" height="${size * 0.6}" rx="3" opacity=".22"${rest.match(/ fill="[^"]*"/)?.[0] ?? ''}/>`;
});
function paint() { const s = draw(schema, card, placed, theme()); svg.innerHTML = locked ? bars(s) : s; look(); light(); }
function look() { svg.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.z})`); }
function fit() { view = fitOf(placed); look(); }
function zoom(by, x = pane.clientWidth / 2, y = pane.clientHeight / 2) {
  const z = Math.min(MAX, Math.max(MIN, view.z * by));
  view = { z, x: x - (x - view.x) * z / view.z, y: y - (y - view.y) * z / view.z };
  look();
}
/** Lights the lines of one table and fades the rest. */
function light(k = picked) {
  const on = k && card.has(k);
  svg.classList.toggle('lit', !!on);
  const near = new Set([k]);
  svg.querySelectorAll('.l').forEach(l => {
    const hit = on && (l.dataset.a === k || l.dataset.b === k);
    l.classList.toggle('on', !!hit);
    if (hit) near.add(l.dataset.a).add(l.dataset.b);
  });
  svg.querySelectorAll('.t').forEach(t => t.classList.toggle('on', !!on && near.has(t.dataset.k)));
}

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
function report() {
  const missing = schema.tables.filter(t => t.missing).map(t => t.name);
  const some = schema.kind !== 'none';
  pane.classList.toggle('empty', !some);
  gate(some);
  if (!some) {
    const t = text.value.trim();
    said.textContent = !t ? 'Paste your SQL to see its diagram.'
      : /\b(select|insert|update)\b/i.test(t) ? 'This SQL reads or changes rows. The diagram needs the statements that create the tables, the ones that start with CREATE TABLE.'
        : 'No tables found yet. Paste SQL with CREATE TABLE statements, or a Prisma schema with models.';
    return;
  }
  said.textContent = [`${many(schema.tables.length - missing.length, 'table')}, ${many(schema.links.length, 'link')}.`,
    missing.length ? `${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''} ${missing.length === 1 ? 'is' : 'are'} linked to but not in your ${schema.kind === 'prisma' ? 'schema' : 'SQL'}, so ${missing.length === 1 ? 'it has' : 'they have'} a dashed edge.` : '',
    ...schema.notes.slice(0, 2)].filter(Boolean).join(' ');
  pane.setAttribute('aria-label', locked ? 'Your diagram, without its names until you sign in' : `Diagram of ${many(schema.tables.length, 'table')}: ${schema.tables.slice(0, 30).map(t => t.name).join(', ')}`);
}

/** The free account step, over a diagram without its words. */
function gate(some) {
  const own = example < 0, shut = some && !member() && (own || asked);
  locked = shut && own;
  tool.classList.toggle('locked', locked);
  pane.inert = locked;
  $('later').hidden = own;
  $('gate').hidden = !shut;
  document.querySelectorAll('[data-needs], #grow').forEach(b => { b.disabled = !some || locked; });
  if (!shut) return;
  $('gate-title').textContent = own ? 'Your diagram is ready' : 'Save it with a free account';
  $('gate-says').textContent = tooBig ? 'This SQL is too big to keep while you sign in. Sign in first, then add it again.'
    : own ? `We found ${many(schema.tables.filter(t => !t.missing).length, 'table')} and ${many(schema.links.length, 'link')}. Sign in to see how they fit together.`
      : 'You can then save this diagram, and open the ones you make from your own SQL.';
}
/** True for a member. Anyone else is asked to make an account first. */
function allowed() {
  if (member()) return true;
  asked = true; gate(true); $('gate-title').focus();
  return false;
}
$('later').addEventListener('click', () => { asked = false; gate(true); $('png').focus(); });
$('join').addEventListener('click', () => {
  count('ER diagram: sign up');
  if (!window.Account) { location.assign('https://app.livemap.in'); return; }
  if (window.Account.ask(TOOL, tooBig ? '' : text.value) === false) { tooBig = true; gate(true); }
});

function read(refit = true) {
  schema = readSchema(text.value);
  report(); layOut(); paint();
  $('tidy').hidden = !moved.size;
  if (refit) fit();
}

/* ---------- the editor ---------- */

let wait = 0, counted = false;
function save() { try { example < 0 && text.value.trim() ? sessionStorage.setItem(KEEP, text.value) : sessionStorage.removeItem(KEEP); } catch { /* too long, or storage is off */ } }
function mark() { document.querySelectorAll('#examples button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === example))); }
function put(value, from) {
  text.value = value; text.scrollTop = 0; example = from; moved = new Map(); picked = null; asked = tooBig = false;
  mark(); save(); read();
}
text.addEventListener('input', () => {
  if (example >= 0) { example = -1; mark(); }
  tooBig = false;
  clearTimeout(wait);
  wait = setTimeout(() => {
    save(); read();
    if (!counted && schema.kind !== 'none') { counted = true; count('ER diagram', { from: schema.kind }); }
  }, 200);
});
// An example is there to be replaced: the first click selects it, so a paste takes its place.
text.addEventListener('focus', () => { if (example >= 0) setTimeout(() => text.select()); });
EXAMPLES.forEach(([name, sql], i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = name;
  b.addEventListener('click', () => { put(sql, i); count('ER diagram: example', { name }); });
  $('examples').append(b);
});
$('clear').addEventListener('click', () => { put('', -1); text.focus(); });

async function open(files) {
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })); // migrations run in the order of their names
  if (!list.length) return;
  if (list.reduce((s, f) => s + f.size, 0) > 20e6) { said.textContent = 'That is over 20 MB. Export the tables without their rows, as shown below, and try again.'; return; }
  put((await Promise.all(list.map(f => f.text()))).join('\n\n'), -1);
  if (schema.kind !== 'none') count('ER diagram', { from: 'file' });
}
$('file').addEventListener('change', e => { open(e.target.files); e.target.value = ''; });
$('open').addEventListener('click', () => $('file').click());
let over = 0;
tool.addEventListener('dragenter', e => { if (e.dataTransfer.types.includes('Files')) { over++; tool.classList.add('drop'); } });
tool.addEventListener('dragleave', () => { if (over && !--over) tool.classList.remove('drop'); });
tool.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
tool.addEventListener('drop', e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); over = 0; tool.classList.remove('drop'); open(e.dataTransfer.files); });

/* ---------- moving around ---------- */

const full = () => tool.classList.contains('full');
const hold = new Map(); // fingers or mouse on the picture
let drag = null, far = 0, hovered;
const spot = e => { const r = pane.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
let frame = 0;
const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; paint(); }); };

pane.addEventListener('pointerdown', e => {
  if (e.button) return;
  hold.set(e.pointerId, spot(e));
  if (hold.size === 1) {
    far = 0;
    const k = e.target.closest('.t')?.dataset.k;
    // On a phone a finger scrolls the page past the picture; tables move in the full screen view.
    drag = { k: k && (e.pointerType === 'mouse' || full()) ? k : null, tap: k };
  } else drag = null;
});
pane.addEventListener('pointermove', e => {
  if (!hold.has(e.pointerId)) { if (e.pointerType === 'mouse' && !picked) { const k = e.target.closest('.t')?.dataset.k; if (k !== hovered) light(hovered = k); } return; }
  const was = hold.get(e.pointerId), now = spot(e);
  if (hold.size === 2) {
    const other = [...hold].find(([id]) => id !== e.pointerId)[1];
    const d = p => Math.hypot(p.x - other.x, p.y - other.y);
    const mid = p => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
    view.x += mid(now).x - mid(was).x; view.y += mid(now).y - mid(was).y;
    zoom(d(now) / Math.max(1, d(was)), mid(now).x, mid(now).y);
    far = 99;
  } else {
    far += Math.hypot(now.x - was.x, now.y - was.y);
    if (far > 4) {
      if (!pane.hasPointerCapture(e.pointerId)) pane.setPointerCapture(e.pointerId);
      if (drag?.k && placed.pos.has(drag.k)) {
        const p = placed.pos.get(drag.k), to = { x: p.x + (now.x - was.x) / view.z, y: p.y + (now.y - was.y) / view.z };
        placed.pos.set(drag.k, to); moved.set(drag.k, to); loosen(); $('tidy').hidden = false; soon();
      } else { view.x += now.x - was.x; view.y += now.y - was.y; look(); }
    }
  }
  hold.set(e.pointerId, now);
});
const lift = e => {
  if (!hold.delete(e.pointerId)) return;
  if (e.type === 'pointerup' && far <= 4 && !hold.size) {
    if (e.pointerType !== 'mouse' && !full()) { grow(true); return; }
    picked = drag?.tap && drag.tap !== picked ? drag.tap : null;
    light();
  }
  if (!hold.size) drag = null;
};
pane.addEventListener('pointerup', lift);
pane.addEventListener('pointercancel', lift);
pane.addEventListener('pointerleave', () => { hovered = undefined; if (!hold.size) light(); });
// The wheel scrolls the page, unless Ctrl or ⌘ is held (a trackpad pinch counts) or the picture is full screen.
pane.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey || full())) return;
  e.preventDefault();
  const p = spot(e);
  if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 120), p.x, p.y);
  else { view.x -= e.deltaX; view.y -= e.deltaY; look(); }
}, { passive: false });
pane.addEventListener('keydown', e => {
  if (e.target !== pane) return;
  const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
  if (step) { view.x += step[0]; view.y += step[1]; look(); }
  else if (e.key === '+' || e.key === '=') zoom(1.25);
  else if (e.key === '-') zoom(0.8);
  else if (e.key === '0') fit();
  else return;
  e.preventDefault();
});

$('in').addEventListener('click', () => zoom(1.25));
$('out').addEventListener('click', () => zoom(0.8));
$('fit').addEventListener('click', fit);
$('tidy').addEventListener('click', () => { moved = new Map(); read(); });
$('keys').addEventListener('click', () => { keysOnly = !keysOnly; $('keys').setAttribute('aria-pressed', String(keysOnly)); moved = new Map(); read(); });
function grow(on) {
  tool.classList.toggle('full', on);
  document.documentElement.style.overflow = on ? 'hidden' : '';
  $('grow').textContent = on ? 'Close' : 'Full screen';
  layOut(); paint(); fit();
}
$('grow').addEventListener('click', () => grow(!full()));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && full()) { grow(false); $('grow').focus(); } });

let size = '';
new ResizeObserver(() => {
  const now = `${pane.clientWidth}x${pane.clientHeight}`;
  if (now === size) return;
  size = now; layOut(); paint(); fit();
}).observe(pane);
new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ---------- saving ---------- */

let fonts = null;
/** The page's font, put inside a saved picture so it looks the same everywhere. */
function fontCss() {
  return fonts ??= Promise.all([['Regular', 400], ['SemiBold', 600]].map(async ([name, weight]) => {
    const bytes = new Uint8Array(await (await fetch(`/assets/fonts/Inter-${name}.woff2`)).arrayBuffer());
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return `@font-face{font-family:'Inter';font-weight:${weight};src:url(data:font/woff2;base64,${btoa(s)}) format('woff2')}`;
  })).then(x => x.join('')).catch(() => '');
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const flash = (b, words) => { const was = b.dataset.was ??= b.textContent; b.textContent = words; setTimeout(() => { b.textContent = was; }, 1800); };
/** Saved pictures are always on white, for documents and slides. */
const picture = async () => file(schema, card, placed, { credit: CREDIT, css: await fontCss() });

$('png').addEventListener('click', async e => {
  if (!allowed()) return;
  const b = e.currentTarget, { svg: s, w, h } = await picture();
  const img = new Image(w, h);
  const url = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }));
  try {
    img.src = url; await img.decode();
    // Twice the size for sharp text, within what phones can draw (16 million pixels).
    const z = Math.min(2, Math.sqrt(16e6 / (w * h)), 8000 / w, 8000 / h);
    const c = document.createElement('canvas');
    c.width = Math.floor(w * z); c.height = Math.floor(h * z);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(done => c.toBlob(done, 'image/png'));
    if (!blob) throw new Error('no picture');
    download(blob, 'er-diagram.png'); count('ER diagram: save', { as: 'png' });
  } catch { flash(b, 'Try SVG instead'); } finally { URL.revokeObjectURL(url); }
});
$('save-svg').addEventListener('click', async () => { if (!allowed()) return; download(new Blob([(await picture()).svg], { type: 'image/svg+xml' }), 'er-diagram.svg'); count('ER diagram: save', { as: 'svg' }); });
$('mermaid').addEventListener('click', async e => {
  if (!allowed()) return;
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(toMermaid(schema)); flash(b, 'Copied'); count('ER diagram: save', { as: 'mermaid' }); }
  catch { flash(b, 'Couldn’t copy'); }
});
document.querySelectorAll('[data-connect]').forEach(a => a.addEventListener('click', () => count('ER diagram: connect GitHub')));

/* ---------- start ---------- */

let kept = '';
try { kept = sessionStorage.getItem(KEEP) ?? ''; } catch { /* storage is off */ }
// Back from the account step, signed in or not: what they came with, drawn.
const back = window.Account?.back(TOOL) ?? null;
const start = back || kept || EXAMPLES[0][1];
put(start, EXAMPLES.findIndex(e => e[1] === start));
if (back !== null) { tool.scrollIntoView({ block: 'start' }); if (member()) count('ER diagram: signed in'); }
// Card widths depend on the font.
Promise.all(['400 13px Inter', '600 14px Inter'].map(f => document.fonts.load(f))).then(() => read());
