// Builds the blog at livemap.in/blog from src/blog into public/blog, and sitemap.xml and llms.txt for the whole site.
// Run it after build/docs.mjs: it reads the built docs and uses their stylesheet.
// Each post in src/blog/posts/<address>.html starts with a comment:
//   <!--
//   title: What is vibe coding?
//   description: One line for search engines and the blog page.
//   date: 2026-12-28
//   updated: 2027-01-10   (optional)
//   author: A name        (optional, LiveMap if left out)
//   draft: true           (optional, leaves the post out)
//   tool: breach-check    the free tool (src/landing) that solves the reader's question
//   answer: The answer in one or two sentences. People, search engines and AI tools read it first.
//   offer: What the tool does for this reader, in one sentence.
//   button: Check my website
//   related: security-headers, env-file   (optional, other posts to show first)
//   -->
// The title becomes the h1, then come the short answer and the tool, so the body starts with the first section.
// Every h2 is a question people search for, and the first sentence under it answers it. The questions under
// <h2 id="questions"> (an h3 each) also become FAQPage data.
// A post waits, unlisted, until its tool's page is there. Vercel previews show it anyway.
// Usage: node build/blog.mjs [out=public] [posts=src/blog/posts]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSchema } from '../src/landing/er-diagram/schema.js';
import { arrange, cards, file as svgFile } from '../src/landing/er-diagram/draw.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src/blog');
const pub = path.resolve(root, process.argv[2] ?? 'public');
const postsDir = path.resolve(root, process.argv[3] ?? 'src/blog/posts');
const out = path.join(pub, 'blog');
const SITE = 'https://www.livemap.in';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const slugify = s => text(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const human = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const meta = file => Object.fromEntries((/^<!--([\s\S]*?)-->/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '').split('\n').map(l => /^\s*(\w+):\s*(.+?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]]));
const problems = [];

const layout = fs.readFileSync(path.join(src, 'layout.html'), 'utf8');
const css = fs.readFileSync(path.join(src, 'blog.css'), 'utf8');
const allCss = css + fs.readFileSync(path.join(root, 'src/docs/docs.css'), 'utf8');
const version = allCss.length.toString(36) + [...allCss].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

const landing = path.join(root, 'src/landing');
const tools = fs.readdirSync(landing).filter(f => f.endsWith('.html')).sort().map(f => ({ url: `/${f.slice(0, -5)}`, ...meta(path.join(landing, f)) }));
const preview = process.env.VERCEL_ENV === 'preview' || process.env.BLOG_PREVIEW === '1';

const posts = [], waiting = [], pictures = [];
for (const file of fs.existsSync(postsDir) ? fs.readdirSync(postsDir).filter(f => f.endsWith('.html')).sort() : []) {
  const slug = file.slice(0, -5);
  const raw = fs.readFileSync(path.join(postsDir, file), 'utf8');
  const head = /^<!--([\s\S]*?)-->\s*/.exec(raw);
  if (!head) { problems.push(`${file}: no title comment at the top`); continue; }
  const meta = Object.fromEntries(head[1].split('\n').map(l => /^\s*(\w+):\s*(.+?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]]));
  if (meta.draft === 'true') continue;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) problems.push(`${file}: use small letters, digits and hyphens in the name`);
  for (const k of ['title', 'description', 'date', 'tool', 'answer', 'offer', 'button']) if (!meta[k]) problems.push(`${file}: ${k} is required`);
  for (const k of ['date', 'updated']) if (meta[k] && !isDate(meta[k])) problems.push(`${file}: ${k} must be a real date like 2026-12-28`);
  if (meta.answer?.length > 330) problems.push(`${file}: the answer is ${meta.answer.length} letters long, keep it under 330`);
  if (/\u2014|&mdash;/.test(raw)) problems.push(`${file} has an em dash`);
  let body = raw.slice(head[0].length);
  if (/<h1[\s>]/.test(body)) problems.push(`${file}: remove the h1, the title is added for you`);
  const seen = new Set(), toc = [];
  body = body.replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g, (all, attrs = '', inner) => {
    let id = /\sid="([^"]+)"/.exec(attrs)?.[1];
    if (!id) {
      const base = slugify(inner) || 'section'; id = base;
      for (let n = 2; seen.has(id); n++) id = `${base}-${n}`;
      attrs += ` id="${id}"`;
    }
    seen.add(id); toc.push([id, text(inner)]);
    return `<h2${attrs}>${inner}</h2>`;
  });
  // <div class="er" data-name="Library"> around a block of SQL: the free ER diagram generator draws it, so the picture always matches the SQL.
  body = body.replace(/<div class="er" data-name="([^"]+)">\s*(<pre><code>([\s\S]*?)<\/code><\/pre>)\s*<\/div>/g, (_, name, pre, sql) => {
    const schema = readSchema(sql.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')), card = cards(schema.tables), // parents on the left or on top, whichever is narrower: the column is
      placed = [false, true].map(down => arrange(card, schema.links, 1, down)).sort((a, b) => svgFile(schema, card, a).w - svgFile(schema, card, b).w)[0];
    if (!schema.links.length) problems.push(`${file}: no links in the SQL of ${name}`);
    const names = schema.tables.map(t => t.name.replace(/_/g, ' ')), at = `/blog/${slug}-${slugify(name)}`;
    const img = ['light', 'dark'].map(theme => {
      const p = svgFile(schema, card, placed, { theme, credit: 'Made with livemap.in/er-diagram-generator' });
      pictures.push([`${at.slice(6)}${theme === 'dark' ? '-dark' : ''}.svg`, p.svg]);
      return `<a class="${theme === 'dark' ? 'd' : 'l'}" href="${at}${theme === 'dark' ? '-dark' : ''}.svg"><img src="${at}${theme === 'dark' ? '-dark' : ''}.svg" width="${Math.round(p.w)}" height="${Math.round(p.h)}" loading="lazy" alt="ER diagram for ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name[0].toLowerCase()}${name.slice(1)}: ${names.slice(0, -1).join(', ')} and ${names.at(-1)}"></a>`;
    }).join('');
    return `<figure class="shot">${img}</figure>\n<details><summary>The SQL for this diagram</summary>${pre}</details>`;
  });
  for (const m of body.matchAll(/src="\/assets\/([^"]+)"/g)) if (!fs.existsSync(path.join(root, 'src/assets', m[1]))) problems.push(`${file} uses /assets/${m[1]}, which is not in src/assets`);
  for (const m of body.matchAll(/href="\/assets\/([^"]+)"/g)) if (!fs.existsSync(path.join(root, 'src/assets', m[1]))) problems.push(`${file} links to /assets/${m[1]}, which is not in src/assets`);
  for (const m of body.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(m[0])) problems.push(`${file} has a picture with no alt text`);
  // The common questions, for FAQPage data.
  const asked = body.split(/<h2[^>]*\sid="questions"[^>]*>/)[1]?.split(/<h2[\s>]/)[0] ?? '';
  const faq = [...asked.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3[\s>]|$)/g)].map(m => [text(m[1]), text(m[2])]);
  if (!faq.length) problems.push(`${file}: no questions under <h2 id="questions">`);
  if (!preview && !tools.some(t => t.url === `/${meta.tool}`)) { waiting.push(`${slug} (for /${meta.tool})`); continue; }
  posts.push({ slug, faq, ...meta, author: meta.author ?? 'LiveMap', body, toc, minutes: Math.max(1, Math.round(text(body).split(' ').length / 220)) });
}
posts.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.slug.localeCompare(b.slug));

// links between posts, to the free tools and to docs pages must exist
const known = new Set(posts.map(p => p.slug));
for (const p of posts) {
  for (const m of p.body.matchAll(/href="\/blog\/([a-z0-9-]+)(?![a-z0-9.-])/g)) if (!known.has(m[1])) problems.push(`${p.slug}.html links to /blog/${m[1]}, which does not exist`);
  for (const o of (p.related ?? '').split(',').map(o => o.trim()).filter(Boolean)) if (!known.has(o) && !waiting.some(w => w.startsWith(`${o} `))) problems.push(`${p.slug}.html is related to ${o}, which does not exist`);
  for (const m of p.body.matchAll(/href="\/([a-z0-9-]+)["#]/g)) if (!tools.some(t => t.url === `/${m[1]}`) && !['demo', 'replay', 'docs', 'blog', 'pricing', 'privacy', 'terms', 'contact'].includes(m[1]) && !preview) problems.push(`${p.slug}.html links to /${m[1]}, which does not exist`);
  for (const m of p.body.matchAll(/href="\/docs\/([a-z0-9-]+)/g)) if (!fs.existsSync(path.join(root, 'src/docs/pages', `${m[1]}.html`))) problems.push(`${p.slug}.html links to /docs/${m[1]}, which does not exist`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'blog.css'), css);
for (const [name, svg] of pictures) fs.writeFileSync(path.join(out, name), svg);

const page = ({ title, desc, url, head, main }) => layout
  .replaceAll('%TITLE%', () => esc(title)).replaceAll('%DESC%', () => esc(desc)).replaceAll('%PATH%', () => url)
  .replaceAll('%VERSION%', version).replace('%HEAD%', () => head).replace('%MAIN%', () => main);
const toolOf = p => tools.find(t => t.url === `/${p.tool}`) ?? { url: `/${p.tool}`, name: p.tool.replace(/-/g, ' ') };
// The tool, offered under the short answer and again at the end. Breach Check starts from here: the address goes along in the
// browser's own storage, never in a link, because pages count the links they are opened with.
const offer = (p, at, title) => {
  const t = toolOf(p), id = `address-${at}`;
  return `<aside class="tool" data-tool="${esc(p.tool)}" data-at="${at}" aria-label="Free tool">
      ${title}<p>${esc(p.offer)}</p>
      ${p.tool === 'breach-check' ? `<form class="ask" action="${t.url}" novalidate><label class="hide" for="${id}">Your website address</label><input id="${id}" type="text" inputmode="url" autocomplete="url" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="yourwebsite.com" maxlength="300"><button class="btn solid" type="submit">${esc(p.button)}</button></form>` : `<a class="btn solid" href="${t.url}">${esc(p.button)}</a>`}
      <p class="fine">Free with a LiveMap account. No card.</p>
    </aside>`;
};
const script = `<script>
(function () {
  function count(el) { if (window.va) window.va('event', { name: 'Blog: tool', data: { tool: el.dataset.tool, at: el.dataset.at, post: location.pathname.split('/').pop() } }); }
  document.querySelectorAll('.tool').forEach(function (el) {
    var form = el.querySelector('form'), link = el.querySelector('a.btn');
    if (link) link.addEventListener('click', function () { count(el); });
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault(); count(el);
      try { sessionStorage.setItem('livemap:check', form.querySelector('input').value.trim()); } catch (x) { /* they type it again there */ }
      location.assign(form.getAttribute('action'));
    });
  });
})();
</script>`;
const when = p => `<time datetime="${p.date}">${human(p.date)}</time>`;

fs.writeFileSync(path.join(out, 'index.html'), page({
  title: 'LiveMap blog: clear answers for people who build with AI',
  desc: 'Clear answers to the questions people ask when they build and launch an app: website security, databases, GitHub and Claude. Each one comes with a free tool.',
  url: '/blog',
  head: posts.length ? '' : '<meta name="robots" content="noindex">',
  main: `<main id="main" class="blog">
  <h1>Clear answers for people who build with AI</h1>
  <p class="lead">Each guide answers one question, then gives you a free tool that does the work.</p>
  ${posts.length ? `<ul class="posts">${posts.map(p => `<li><a href="/blog/${p.slug}"><div class="when">${when(p)}<br>${p.minutes} min read</div><div><h2>${esc(p.title)}</h2><p>${esc(p.answer)}</p><p class="with">Free tool: ${esc(toolOf(p).name)}</p></div></a></li>`).join('')}</ul>` : `<p class="none">New guides are on the way. Until then, these free tools do the work for you.</p>
  <ul class="posts tools">${tools.map(t => `<li><a href="${t.url}"><div class="when">Free tool</div><div><h2>${esc(t.name)}</h2><p>${esc(t.description)}</p></div></a></li>`).join('')}</ul>`}
</main>`,
}));

for (const p of posts) {
  const url = `/blog/${p.slug}`;
  const org = { '@type': 'Organization', name: 'LiveMap', url: SITE };
  const data = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description, abstract: p.answer, inLanguage: 'en-IN', datePublished: p.date, dateModified: p.updated ?? p.date,
    author: p.author === 'LiveMap' ? org : { '@type': 'Person', name: p.author }, publisher: org, image: `${SITE}/images/og.jpg`, mainEntityOfPage: SITE + url };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['LiveMap', '/'], ['Blog', '/blog'], [p.title, url]].map(([name, at], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + at })) };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map(([name, answer]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: answer } })) };
  const first = (p.related ?? '').split(',').map(o => o.trim());
  const rank = o => (first.includes(o.slug) ? first.indexOf(o.slug) : o.tool === p.tool ? 50 : 99);
  const others = posts.filter(o => o !== p).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  fs.writeFileSync(path.join(out, `${p.slug}.html`), page({
    title: p.title, desc: p.description, url,
    head: `<meta name="author" content="${esc(p.author)}">\n<meta property="og:type" content="article">\n<meta property="article:published_time" content="${p.date}">\n${[data, crumbs, faq].map(d => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`).join('\n')}`,
    main: `<div class="post">
  <main id="main" class="doc">
    <p class="crumbs"><a href="/blog">All posts</a></p>
    <h1>${esc(p.title)}</h1>
    <p class="when">${when(p)}${p.updated ? ` · Updated ${human(p.updated)}` : ''} · ${p.minutes} min read · ${p.author === 'LiveMap' ? '' : 'By '}${esc(p.author)}</p>
    <section class="short" aria-label="Short answer"><strong>Short answer</strong><p>${esc(p.answer)}</p></section>
    ${offer(p, 'top', '')}
    <article>
${p.body.trim()}
    </article>
    ${offer(p, 'end', `<h2>${esc(toolOf(p).name)}</h2>`)}
    <p class="about">LiveMap shows what your AI coding agents are changing in your code, live, and checks it for security holes before you launch. <a href="/">See LiveMap</a></p>
    ${others.length ? `<nav class="more" aria-label="More posts"><h2>Read next</h2>${others.map(o => `<a href="/blog/${o.slug}">${esc(o.title)}</a>`).join('')}</nav>` : ''}
  </main>
  <aside class="toc" aria-label="On this page">${p.toc.length > 1 ? `<h3>On this page</h3>${p.toc.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}` : ''}</aside>
</div>
${script}`,
  }));
}

// The sitemap: home, the replay (/demo only leads to the app), every docs page, and the blog once it has posts.
const docs = fs.readdirSync(path.join(pub, 'docs')).filter(f => f.endsWith('.html')).sort().map(f => (f === 'index.html' ? '/docs' : `/docs/${f.slice(0, -5)}`));
const latest = posts.map(p => p.updated ?? p.date).sort().at(-1);
const urls = [['/'], ['/replay'], ...docs.map(d => [d]), ...(posts.length ? [['/blog', latest]] : []), ...posts.map(p => [`/blog/${p.slug}`, p.updated ?? p.date])];
fs.writeFileSync(path.join(pub, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `  <url><loc>${SITE}${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
// llms.txt: a short guide to the site for AI tools (llmstxt.org). It lists the same pages as the sitemap.
const line = (title, url, desc) => `- [${title}](${SITE}${url}): ${desc}`;
const docLines = docs.map(d => { const m = meta(path.join(root, 'src/docs/pages', `${d === '/docs' ? 'index' : d.slice(6)}.html`)); return line(m.title, d, m.description); });
fs.writeFileSync(path.join(pub, 'llms.txt'), `${fs.readFileSync(path.join(root, 'src/llms.txt'), 'utf8').trim()}

## Docs

${docLines.join('\n')}
${posts.length ? `
## Guides

${posts.map(p => line(p.title, `/blog/${p.slug}`, p.answer)).join('\n')}
` : ''}`);
console.log(`blog: ${posts.length} posts, sitemap: ${urls.length} pages${waiting.length ? `, waiting: ${waiting.join(', ')}` : ''}`);
