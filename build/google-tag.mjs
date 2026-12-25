// Puts the Google tag right after <head> on every built page, once.
// The container is GTM-5LN5WVMG; Google Analytics is set up inside it, in Tag Manager.
// demo/replay.html is left out: it runs inside /demo, so each visit there would count twice.
// Usage: node build/google-tag.mjs [out=public]
import fs from 'node:fs';
import path from 'node:path';

const pub = path.resolve(process.argv[2] ?? 'public');
const skip = new Set(['demo/replay.html']);
const tag = `
<!-- Google tag -->
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-5LN5WVMG"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>`;

const pages = fs.readdirSync(pub, { recursive: true }).map(f => f.split(path.sep).join('/'))
  .filter(f => f.endsWith('.html') && !f.startsWith('assets/') && !skip.has(f)).sort();
for (const page of pages) {
  const file = path.join(pub, page);
  const html = fs.readFileSync(file, 'utf8');
  if (!html.includes('<head>')) throw new Error(`${page}: no <head>`);
  if (html.includes('googletagmanager.com')) throw new Error(`${page}: already has a Google tag`);
  fs.writeFileSync(file, html.replace('<head>', () => `<head>${tag}`));
}
console.log(`google tag: ${pages.length} pages`);
