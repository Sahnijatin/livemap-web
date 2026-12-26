// Builds the Terms, Privacy, Refunds and Contact pages into <out>/{slug}.html.
// Fills {{LEGAL_NAME}}, {{ENTITY}}, {{SUPPORT_EMAIL}} and {{EFFECTIVE_DATE}} from src/legal/legal.json
// and stops the build when a value is empty, a placeholder is left over, or a page has an em dash.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'public';
const dir = new URL('../src/legal/', import.meta.url).pathname;
export const PAGES = [
  ['terms', 'Terms of Service'],
  ['privacy', 'Privacy Policy'],
  ['refunds', 'Refund and Cancellation Policy'],
  ['contact', 'Contact'],
];
export const LEGAL_LINKS = PAGES.map(([slug, title]) => `<a href="/${slug}">${slug === 'refunds' ? 'Refunds' : title.replace(' of Service', '').replace(' Policy', '')}</a>`).join('');

const values = JSON.parse(readFileSync(join(dir, 'legal.json'), 'utf8'));
const empty = Object.entries(values).filter(([, v]) => !String(v).trim()).map(([k]) => k);
if (empty.length) throw new Error(`src/legal/legal.json: fill in ${empty.join(', ')}`);

const layout = readFileSync(join(dir, 'layout.html'), 'utf8');
for (const [slug, title] of PAGES) {
  let body = readFileSync(join(dir, `${slug}.html`), 'utf8');
  for (const [k, v] of Object.entries(values)) body = body.replaceAll(`{{${k}}}`, String(v));
  const page = layout.replaceAll('%TITLE%', title).replace('%BODY%', () => body).replace('%LEGAL_LINKS%', LEGAL_LINKS);
  if (/\{\{[A-Z_]+\}\}/.test(page)) throw new Error(`${slug}.html: placeholder left: ${page.match(/\{\{[A-Z_]+\}\}/)[0]}`);
  if (/\u2014|&mdash;/.test(page)) throw new Error(`${slug}.html has an em dash`);
  writeFileSync(join(out, `${slug}.html`), page);
}
console.log(`legal pages: ${PAGES.map(p => p[0]).join(', ')}`);
