// Builds the docs at livemap.in/docs from src/docs into public/docs.
// Each page in src/docs/pages/<slug>.html starts with a comment holding its title and description:
//   <!--
//   title: Getting started
//   description: One line for search engines and link previews.
//   -->
// The script adds ids to h2 headings, writes "On this page" from them, the sidebar and the previous/next links,
// and stops the build on a link to a docs page that does not exist or on an em dash.
// Usage: node build/docs.mjs [out=public]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src/docs');
const out = path.resolve(root, process.argv[2] ?? 'public', 'docs');

/** The sidebar, in reading order. The first page is /docs itself. */
export const NAV = [
  { group: 'Start here', pages: [
    ['index', 'Overview'],
    ['getting-started', 'Getting started'],
  ] },
  { group: 'The web app', pages: [
    ['dashboard', 'Team dashboard'],
    ['map', 'The map of a repository'],
    ['breach-check', 'Breach Check'],
    ['teams', 'Teams and roles'],
  ] },
  { group: 'Connect your AI tools', pages: [
    ['connect', 'Connect Claude and other AI apps'],
    ['cloud-agents', 'Cloud agents'],
  ] },
  { group: 'On your computer', pages: [
    ['command-line', 'LiveMap on your computer'],
  ] },
  { group: 'Account and help', pages: [
    ['plans', 'Plans and billing'],
    ['privacy', 'Privacy and security'],
    ['troubleshooting', 'Troubleshooting and FAQ'],
  ] },
];

const order = NAV.flatMap(g => g.pages);
const href = slug => (slug === 'index' ? '/docs' : `/docs/${slug}`);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const slugify = s => text(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const layout = fs.readFileSync(path.join(src, 'layout.html'), 'utf8');
const css = fs.readFileSync(path.join(src, 'docs.css'), 'utf8');
const version = String(css.length.toString(36)) + String([...css].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36));
const known = new Set(order.map(([s]) => s));
const problems = [];
const anchors = new Map(); // slug -> ids on that page
const wanted = []; // [from, slug, id]

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'docs.css'), css);

for (const [i, [slug, label]] of order.entries()) {
  const file = path.join(src, 'pages', `${slug}.html`);
  const raw = fs.readFileSync(file, 'utf8');
  const head = /^<!--([\s\S]*?)-->\s*/.exec(raw);
  if (!head) throw new Error(`${slug}.html: no title comment at the top`);
  const meta = Object.fromEntries(head[1].split('\n').map(l => /^\s*(\w+):\s*(.+?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]]));
  if (!meta.title || !meta.description) throw new Error(`${slug}.html: title and description are required`);
  let body = raw.slice(head[0].length);

  // ids on h2 headings, unique within the page
  const seen = new Set();
  const toc = [];
  body = body.replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g, (all, attrs = '', inner) => {
    let id = /\sid="([^"]+)"/.exec(attrs)?.[1];
    if (!id) {
      id = slugify(inner) || 'section';
      let n = 2; const base = id; while (seen.has(id)) id = `${base}-${n++}`;
      attrs += ` id="${id}"`;
    }
    seen.add(id);
    toc.push([id, text(inner)]);
    return `<h2${attrs}>${inner}</h2>`;
  });

  // checks: links to docs pages that exist, and no em dashes
  for (const m of body.matchAll(/href="\/docs(?:\/([a-z0-9-]+))?(?:#([^"]*))?"/g)) {
    if (m[1] && !known.has(m[1])) problems.push(`${slug}.html links to /docs/${m[1]}, which does not exist`);
    else if (m[2]) wanted.push([slug, m[1] ?? 'index', m[2]]);
  }
  anchors.set(slug, seen);
  // every picture a page uses must be in src/assets, which the site build copies to /assets
  for (const m of body.matchAll(/src="\/assets\/([^"]+)"/g)) {
    if (!fs.existsSync(path.join(root, 'src/assets', m[1]))) problems.push(`${slug}.html uses /assets/${m[1]}, which is not in src/assets`);
  }
  if (/\u2014|&mdash;/.test(raw)) problems.push(`${slug}.html has an em dash`);

  const nav = NAV.map(g => `<h3>${esc(g.group)}</h3>` + g.pages.map(([s, l]) =>
    `<a href="${href(s)}"${s === slug ? ' aria-current="page"' : ''}>${esc(l)}</a>`).join('')).join('');
  const tocHtml = toc.length > 1 ? `<h3>On this page</h3>${toc.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}` : '';
  const prev = order[i - 1], next = order[i + 1];
  const pager = `<nav class="pager" aria-label="Previous and next page">${prev ? `<a class="prev" href="${href(prev[0])}"><small>Previous</small><b>${esc(prev[1])}</b></a>` : ''}${next ? `<a class="next" href="${href(next[0])}"><small>Next</small><b>${esc(next[1])}</b></a>` : ''}</nav>`;
  const title = slug === 'index' ? 'LiveMap docs' : meta.title.includes('LiveMap') ? meta.title : `${meta.title} · LiveMap`;

  // What the page is and where it sits, for search engines
  const SITE = 'https://www.livemap.in', url = SITE + href(slug), org = { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'LiveMap', url: `${SITE}/` };
  const trail = [['LiveMap', `${SITE}/`], ['Docs', `${SITE}/docs`], ...(slug === 'index' ? [] : [[label, url]])];
  const data = [
    { '@context': 'https://schema.org', '@type': slug === 'index' ? 'CollectionPage' : 'TechArticle', [slug === 'index' ? 'name' : 'headline']: meta.title, description: meta.description, url, ...(slug === 'index' ? {} : { author: org }), publisher: org },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, item], n) => ({ '@type': 'ListItem', position: n + 1, name, item })) },
  ].map(d => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`).join('\n');

  const html = layout
    .replaceAll('%TITLE%', () => esc(title))
    .replaceAll('%DESC%', () => esc(meta.description))
    .replace('%DATA%', () => data)
    .replaceAll('%PATH%', href(slug))
    .replaceAll('%VERSION%', version)
    .replaceAll('%SLUG%', encodeURIComponent(label))
    .replace('%NAV%', () => nav)
    .replace('%TOC%', () => tocHtml)
    .replace('%PAGER%', () => pager)
    .replace('%BODY%', () => body.trim());
  fs.writeFileSync(path.join(out, slug === 'index' ? 'index.html' : `${slug}.html`), html);
}

for (const [from, to, id] of wanted) {
  if (!anchors.get(to)?.has(id)) problems.push(`${from}.html links to /docs/${to === 'index' ? '' : to}#${id}, which has no such heading`);
}

const extra = fs.readdirSync(path.join(src, 'pages')).filter(f => f.endsWith('.html') && !known.has(f.slice(0, -5)));
if (extra.length) problems.push(`pages not in the sidebar: ${extra.join(', ')}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`docs: ${order.length} pages in ${path.relative(root, out)}`);
