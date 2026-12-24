// Takes the site's pictures of the web app from the app itself, with sample data, so they always show it as it is now.
// Usage: node build/app-shots.mjs <address of a local build of the app: its web/dist, with the map page under /view> [start of a picture's name]
// It also puts each picture's width and height in src/home.html.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), img = path.resolve(here, '../src/assets/img'), home = path.resolve(here, '../src/home.html');
const app = new URL(process.argv[2]).origin, only = process.argv[3];
const b = await chromium.launch();

/** Opens a page of the app and photographs `box` (from the page, in CSS pixels), `out` pixels wide. Nothing outside this machine is asked for anything. */
async function shot(name, { at, w, h = 1600, out, theme = 'light', box, answer, ready }) {
  if (only && !name.startsWith(only)) return;
  const size = { width: w, height: h };
  // Once to measure, once at the size that makes the picture exactly `out` pixels wide.
  let scale = 1, clip;
  for (const last of [false, true]) {
    const c = await b.newContext({ viewport: size, deviceScaleFactor: scale, colorScheme: theme, reducedMotion: 'reduce' });
    if (answer) await c.addInitScript(() => localStorage.setItem('sb-lxlkwhdnljcpilepeacl-auth-token', JSON.stringify({ access_token: 'sample', refresh_token: 'sample', expires_at: Date.now() / 1000 + 86400 })));
    await c.route('**/*', r => {
      const u = new URL(r.request().url()), a = answer?.(u);
      if (a !== undefined) return r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, ...(Buffer.isBuffer(a) ? { body: a } : { json: a }) });
      return u.origin === app || /^(data|blob):/.test(u.protocol) ? r.continue() : r.abort();
    });
    const p = await c.newPage();
    await p.goto(app + at);
    await p.locator(ready).first().waitFor();
    await p.evaluate(() => document.fonts.ready);
    // Until nothing has moved for a while: the map page opens a little smaller and grows to its real size within a second or so.
    let was;
    do { was = JSON.stringify(clip); await p.waitForTimeout(1500); clip = await box(p); } while (JSON.stringify(clip) !== was);
    if (last) {
      const { width, height } = jpeg(await p.screenshot({ path: path.join(img, `${name}.jpg`), type: 'jpeg', quality: 86, clip }));
      const page = fs.readFileSync(home, 'utf8');
      fs.writeFileSync(home, page.replace(new RegExp(`(/${name}\\.jpg"[^>]*? width=")\\d+(" height=")\\d+`, 'g'), `$1${width}$2${height}`));
      console.log(name, `${width}x${height}`);
    } else scale = out / clip.width;
    await c.close();
  }
}
/** The width and height of a JPEG, from its header. */
function jpeg(b) {
  let i = 2;
  while (b[i + 1] < 0xc0 || b[i + 1] > 0xc2) i += 2 + b.readUInt16BE(i + 2);
  return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
}
/** The card, as wide as it is, from its top to the end of `last` (or of the card). */
const card = (sel, last) => async p => {
  const e = await p.locator(sel).first().boundingBox(), l = last && await p.locator(last).last().boundingBox();
  return { ...e, height: l ? l.y + l.height - e.y + 11 : e.height };
};
/** A strip of the page from `sel` to `to`, with some of the page around them. */
const strip = (pad, sel, to) => async p => {
  const a = await p.locator(sel).first().boundingBox(), b = await p.locator(to).first().boundingBox();
  return { x: a.x - pad, y: a.y - pad, width: b.x + b.width - a.x + 2 * pad, height: Math.max(a.y + a.height, b.y + b.height) - a.y + 2 * pad };
};

// Proof is switched on per repository, so the sample at /?demo has no page for it. This opens the app's own Proof tab and
// answers what it asks for with a made-up result.
const REPO = '00000000-0000-4000-8000-0000000000a2', now = Date.now(), sha = 'b81d4f0c2e'.padEnd(40, '0');
const tried = [
  { text: 'People can add a product to the cart', result: 'works', says: 'The cart shows 1 item after adding the blue mug.' },
  { text: 'A discount code lowers the total', result: 'broken', says: 'The code was accepted, but the total stayed at $48.00.' },
  { text: 'People get a receipt by email', result: 'unsure', says: 'The private copy cannot send real email.' },
  { text: 'The cart is still there after signing in', result: 'works', says: 'The same product was in the cart after signing in.' },
].map((x, i) => ({ id: `i${i}`, steps: [], ...x }));
const run = { id: 'r1', at: now - 540_000, status: 'ready', branch: 'main', sha, url: null, error: null, cost: 0.34, step: null, trigger: 'manual', works: 2, bad: 1, unsure: 1 };
const state = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(here, 'payload.b64'), 'utf8'), 'base64'))).messages[0][2];
const proof = u => {
  if (u.pathname === '/api/proof') return { open: true, key: true, canAct: true, items: tried.map(({ id, text }) => ({ id, text })), url: null, auto: true, watch: false, watchMail: null, prs: true, runs: [run], lives: [], pulls: [], shown: { id: 'r1', run, report: { items: tried, extras: [] } }, page: null, canShare: false };
  if (u.pathname.startsWith('/api/')) return {};
  if (!u.hostname.endsWith('.supabase.co')) return undefined;
  if (u.pathname.endsWith('/github_repos')) return [{ id: REPO, full_name: 'acme/checkout-web', default_branch: 'main', level: 2, team_id: 't1', removed_at: null, proof_open: true }];
  if (u.pathname.endsWith('/snapshots')) return [{ path: 'x', sha, built_at: new Date(now - 1_200_000).toISOString() }];
  if (u.pathname.includes('/storage/')) return zlib.gzipSync(JSON.stringify({ version: 1, name: 'checkout-web', builtAt: now, truncated: false, state }));
  return [];
};

const CLAIMS = '.box:has(:text-is("Claim Check"))', AGENTS = '.box:has(:text-is("Agents and branches"))', OVERLAPS = '.box:has(:text-is("Overlaps"))';
for (const [end, theme] of [['', 'light'], ['_dark', 'dark']]) {
  await shot(`app_live_hero${end}`, { at: '/?demo', ready: CLAIMS, theme, w: 1240, out: 2000, box: async () => ({ x: 0, y: 0, width: 1240, height: 480.8 }) });
  await shot(`claim-check${end}`, { at: '/?demo', ready: CLAIMS, theme, w: 620, out: 1200, box: card(CLAIMS, `${CLAIMS} .ovs li`) });
  await shot(`claim-check${end}_phone`, { at: '/?demo', ready: CLAIMS, theme, w: 390, out: 740, box: card(CLAIMS, `${CLAIMS} .ovs li`) });
  const tab = { at: `/view/${REPO}?tab=proof`, answer: proof, ready: '.pf-item', theme };
  await shot(`proof${end}`, { ...tab, w: 1320, out: 1200, box: card('.pf-list') });
  await shot(`proof${end}_phone`, { ...tab, w: 390, out: 740, box: card('.pf-list') });
}
const HOLE = '.br-f.open'; // one finding of the sample's Breach Check
for (const [end, theme] of [['', 'light'], ['_dark', 'dark']]) {
  await shot(`finding${end}`, { at: '/view/sample?tab=breach', ready: `${HOLE} .bs-tested`, theme, w: 640, out: 1200, box: card(HOLE, `${HOLE} .bs-diff`) });
  await shot(`finding${end}_phone`, { at: '/view/sample?tab=breach', ready: `${HOLE} .bs-tested`, theme, w: 390, out: 740, box: card(HOLE, `${HOLE} .bs-tested`) });
}
await shot('crop_sessions', { at: '/sessions?demo', ready: 'text=feat/one-click', w: 1040, out: 1400, box: async () => ({ x: 12, y: 146, width: 1016, height: 682 }) });
await shot('crop_live', { at: '/?demo', ready: AGENTS, w: 1000, out: 1400, box: strip(14, AGENTS, OVERLAPS) });

// The docs' pictures: src/assets/docs/<name>-light.webp and -dark.webp, 1600 pixels wide. `box` is what to show, or the whole screen.
async function doc(name, at, ready, { w = 1280, h = 800, box, before } = {}) {
  if (only && !`docs-${name}`.startsWith(only)) return;
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1600 / w, colorScheme: theme, reducedMotion: 'reduce' });
    await c.route('**/*', r => (new URL(r.request().url()).origin === app ? r.continue() : r.abort()));
    const p = await c.newPage();
    await p.goto(app + at);
    await p.locator(ready).first().waitFor();
    await before?.(p);
    await p.waitForTimeout(3000);
    const png = await p.screenshot(box ? { clip: await p.locator(box).first().boundingBox() } : {});
    const { url, size } = await p.evaluate(async d => {
      const i = new Image(); i.src = d; await i.decode();
      const v = document.createElement('canvas'); v.width = 1600; v.height = Math.round(i.height * 1600 / i.width);
      const x = v.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, v.width, v.height);
      return { url: v.toDataURL('image/webp', 0.86), size: `${v.width}x${v.height}` };
    }, `data:image/png;base64,${png.toString('base64')}`);
    fs.writeFileSync(path.resolve(img, `../docs/${name}-${theme}.webp`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`docs ${name}-${theme}`, size);
    await c.close();
  }
}
// Which key Claim Check uses is said in words on the pages, so the pictures leave the app's own line about it out.
const noKey = p => p.evaluate(() => {
  const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (t.nextNode()) t.currentNode.data = t.currentNode.data.replace(/It uses your team's own OpenAI key.*$|\s*\(uses your own OpenAI key[^)]*\)/, '');
});
const map = { w: 1600, h: 956 };
await doc('repo-activity', '/view/sample?tab=activity', 'text=Working on it now', map);
await doc('repo-map', '/view/sample?tab=map', 'text=mailer.ts', { ...map, before: async p => { await p.waitForTimeout(3000); await p.getByText('Fit', { exact: true }).first().click(); } });
await doc('repo-schema', '/view/sample?tab=schema', 'text=customers', map);
await doc('repo-inspector', '/view/sample?tab=map', 'text=mailer.ts', { ...map, before: async p => { await p.waitForTimeout(3000); await p.getByText('client.ts').last().click(); } });
await doc('home', '/?demo', AGENTS, { before: noKey });
await doc('sessions-page', '/sessions?demo', 'text=feat/one-click');
await doc('repositories', '/code?demo', 'text=acme/infra', { before: noKey });
await doc('team', '/team?demo', 'text=Open invites');
await doc('cloud-agents-box', '/code?demo', 'text=acme/infra', { h: 1800, box: '.box:has(:text-is("Cloud agents"))', before: p => p.locator('summary', { hasText: 'sessions live' }).click() });
await b.close();
