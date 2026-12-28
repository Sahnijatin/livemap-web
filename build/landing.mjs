// Builds the landing pages from src/landing into public, inside the blog's header and footer,
// and adds them to sitemap.xml and llms.txt. Run it after build/blog.mjs, which writes both files.
// src/landing/<address>.html becomes livemap.in/<address>. It starts with a comment holding its title, description, name and updated date,
// and, if it is not a security page, a schema.org category such as DeveloperApplication.
// The .css and .js files next to the pages, and everything in the folders there, are copied to /landing. In a page, %VERSION% changes whenever one of them does.
// Usage: node build/landing.mjs [out=public]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src/landing');
const pub = path.resolve(root, process.argv[2] ?? 'public');
const SITE = 'https://www.livemap.in';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`landing: cannot find ${from}`); return text.replace(from, () => to); };

const layout = fs.readFileSync(path.join(root, 'src/blog/layout.html'), 'utf8');
const assets = fs.readdirSync(src, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(src, path.join(e.parentPath, e.name))).filter(f => f.includes(path.sep) || /\.(css|js)$/.test(f)).sort();
const version = [...assets.map(f => fs.readFileSync(path.join(src, f), 'utf8')).join(''), ...fs.readFileSync(path.join(root, 'src/docs/docs.css'), 'utf8')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
fs.mkdirSync(path.join(pub, 'landing'), { recursive: true });
for (const f of assets) fs.cpSync(path.join(src, f), path.join(pub, 'landing', f));

// Vercel Web Analytics (cookieless page views), as on the other pages.
const analytics = '<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script><script defer src="/_vercel/insights/script.js"></script>';

const pages = fs.readdirSync(src).filter(f => f.endsWith('.html')).sort().map(file => {
  const raw = fs.readFileSync(path.join(src, file), 'utf8');
  const head = /^<!--([\s\S]*?)-->\s*/.exec(raw);
  const meta = Object.fromEntries((head?.[1] ?? '').split('\n').map(l => /^\s*(\w+):\s*(.+?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]]));
  for (const key of ['title', 'description', 'name', 'updated']) if (!meta[key]) throw new Error(`${file}: no ${key}`);
  if (raw.includes('\u2014')) throw new Error(`${file}: em dash`);
  for (const m of raw.matchAll(/href="\/docs\/([a-z0-9-]+)/g)) if (!fs.existsSync(path.join(root, 'src/docs/pages', `${m[1]}.html`))) throw new Error(`${file}: links to /docs/${m[1]}, which does not exist`);
  const url = `/${file.slice(0, -5)}`;
  const human = new Date(`${meta.updated}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const data = { '@context': 'https://schema.org', '@type': 'WebApplication', name: meta.name, description: meta.description, url: SITE + url, applicationCategory: meta.category ?? 'SecurityApplication', operatingSystem: 'Web', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, dateModified: meta.updated, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@type': 'Organization', name: 'LiveMap', url: SITE } };
  let html = layout;
  for (const [from, to] of [['%TITLE%', esc(meta.title)], ['%DESC%', esc(meta.description)], ['%PATH%', url], ['%VERSION%', version]]) html = html.replaceAll(from, () => to);
  html = swap(html, '<a class="crumb" href="/blog">Blog</a>', `<span class="crumb">${esc(meta.name)}</span>`);
  html = swap(html, ' aria-current="true"', '');
  html = html.replace(`<a class="navskills" href="${url}">`, `<a class="navskills" href="${url}" aria-current="true">`);
  html = swap(html, '%HEAD%', `<link rel="stylesheet" href="/landing/landing.css?v=${version}">\n<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n${analytics}`);
  html = swap(html, '%MAIN%', raw.slice(head[0].length).replaceAll('%VERSION%', version).replaceAll('%UPDATED%', meta.updated).replaceAll('%UPDATED_HUMAN%', human).trim());
  fs.writeFileSync(path.join(pub, `${url}.html`), html);
  return { url, ...meta };
});

const sitemap = path.join(pub, 'sitemap.xml');
fs.writeFileSync(sitemap, swap(fs.readFileSync(sitemap, 'utf8'), '</urlset>', `${pages.map(t => `  <url><loc>${SITE}${t.url}</loc><lastmod>${t.updated}</lastmod></url>`).join('\n')}\n</urlset>`));
if (pages.length) fs.appendFileSync(path.join(pub, 'llms.txt'), `\n## Free to use\n\n${pages.map(t => `- [${t.name}](${SITE}${t.url}): ${t.description}`).join('\n')}\n`);
console.log(`landing pages: ${pages.length}`);
