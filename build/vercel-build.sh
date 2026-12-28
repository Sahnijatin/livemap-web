#!/usr/bin/env bash
# Vercel build: builds LiveMap from source, assembles the site into public/ and takes the screenshots.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf lm  # the build cache can restore an old checkout
git clone --depth 1 https://github.com/Sahnijatin/livemap lm
(cd lm && npm ci --no-audit --no-fund && npm --prefix ui ci --no-audit --no-fund && npm run build)
rm -rf public
mkdir -p public/replay/fonts public/images
node build/compose.mjs lm/dist build public/replay/session.html
cp src/home.html public/index.html
cp src/replay.html public/replay/index.html
cp src/missing.html public/missing.html
cp src/signed-up.html public/signed-up.html
cp -r src/assets public/assets
cp src/robots.txt public/robots.txt
node build/docs.mjs public
node build/blog.mjs public
node build/landing.mjs public
node build/legal.mjs public
# Vercel Web Analytics (cookieless page views) on the pages people land on.
node -e 'const fs=require("fs");const tag="<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script><script defer src=\"/_vercel/insights/script.js\"></script>";for(const f of ["public/index.html","public/missing.html","public/replay/index.html",...fs.readdirSync("public/docs").filter(n=>n.endsWith(".html")).map(n=>"public/docs/"+n),...fs.readdirSync("public/blog").filter(n=>n.endsWith(".html")).map(n=>"public/blog/"+n)]){const h=fs.readFileSync(f,"utf8");if(!h.includes("</head>"))throw new Error(f+": no </head>");fs.writeFileSync(f,h.replace("</head>",tag+"</head>"))}'
# The Google tag (Tag Manager, which loads Google Analytics) and the cookie banner on every page.
node build/google-tag.mjs public
for w in 400 500 600 700; do cp "lm/ui/node_modules/@fontsource/geist-sans/files/geist-sans-latin-$w-normal.woff2" public/replay/fonts/; done
cp lm/ui/node_modules/@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2 public/replay/fonts/
npm install --prefix build --no-save --no-package-lock --no-audit --no-fund playwright-core@1.56.1 @sparticuz/chromium@141.0.0
SHOTS_SERVERLESS=1 node build/shots.mjs public
# The home page uses its own social preview image.
cp src/og.jpg public/images/og.jpg
ls -la public public/replay public/images
