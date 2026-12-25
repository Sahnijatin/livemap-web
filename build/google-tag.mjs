// Puts the Google tag and the cookie banner (src/consent.js) in the <head> of every built page, once.
// The container is GTM-5LN5WVMG; Google Analytics is set up inside it, in Tag Manager.
// replay/session.html is left out: it runs inside /replay, so each visit there would count twice.
// Usage: node build/google-tag.mjs [out=public]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.resolve(process.argv[2] ?? 'public');
const skip = new Set(['replay/session.html']);
const js = fs.readFileSync(path.join(root, 'src/consent.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '').trim();
const charset = '<meta charset="utf-8">'; // stays first: browsers look for it at the very start of a page

const pages = fs.readdirSync(pub, { recursive: true }).map(f => f.split(path.sep).join('/'))
  .filter(f => f.endsWith('.html') && !f.startsWith('assets/') && !skip.has(f)).sort();
for (const page of pages) {
  const file = path.join(pub, page);
  const html = fs.readFileSync(file, 'utf8');
  if (!html.includes(charset)) throw new Error(`${page}: no ${charset}`);
  if (html.includes('googletagmanager.com')) throw new Error(`${page}: already has a Google tag`);
  fs.writeFileSync(file, html.replace(charset, () => `${charset}\n<script>\n${js}\n</script>`));
}
console.log(`google tag: ${pages.length} pages`);
