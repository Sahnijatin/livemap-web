// Draws src/og.jpg, the picture shown when someone shares a link to livemap.in: the site's one sentence beside the app.
// Usage: node build/og.mjs <picture of the app> (its sample at /?demo, light, 760 px wide, taken at twice the size)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const app = fs.readFileSync(process.argv[2]).toString('base64');
const font = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(src, 'assets/fonts', file)).toString('base64')})}`;
// The same words as the description in the head of the home page.
const words = /<meta name="description" content="([^"]+)">/.exec(fs.readFileSync(path.join(src, 'home.html'), 'utf8'))[1];

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<!doctype html><style>
${font('Display', 600, 'InterDisplay-SemiBold.woff2')}${font('Text', 500, 'Inter-Medium.woff2')}
body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;color:#0f1115;-webkit-font-smoothing:antialiased;
  background:radial-gradient(60% 80% at 15% 0%,rgba(10,124,255,.35),transparent 70%),radial-gradient(50% 70% at 90% 10%,rgba(255,138,0,.28),transparent 70%),radial-gradient(60% 80% at 60% 105%,rgba(240,40,122,.25),transparent 70%),#eef0f7}
.brand{position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:14px;font:600 30px Display;letter-spacing:-.01em}
.mark{width:40px;height:40px;border-radius:12px;background:conic-gradient(from 210deg,#0a7cff,#a64df0,#f0287a,#ff8a00,#0a7cff)}
h1{position:absolute;left:72px;top:140px;width:580px;margin:0;font:600 56px/1.06 Display;letter-spacing:-.045em;text-wrap:balance}
.url{position:absolute;left:72px;top:530px;font:500 20px Text;background:rgba(255,255,255,.88);border-radius:999px;padding:10px 18px}
img{position:absolute;left:690px;top:72px;width:860px;border-radius:18px;box-shadow:0 30px 90px rgba(17,24,39,.25),0 0 0 1px rgba(0,0,0,.06)}
</style><div class="brand"><span class="mark"></span>LiveMap</div><h1>${words.replace('your code', 'your&nbsp;code')}</h1><div class="url">livemap.in</div><img src="data:image/png;base64,${app}">`);
await p.evaluate(() => Promise.all([document.fonts.ready, document.images[0].decode()]));
await p.screenshot({ path: path.join(src, 'og.jpg'), type: 'jpeg', quality: 90 });
await b.close();
