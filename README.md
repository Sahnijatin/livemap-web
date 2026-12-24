# livemap.in

The LiveMap website.

- `src/` holds the pages and the Vercel config. The docs at livemap.in/docs are in `src/docs/`: one file per page in `pages/`, with `layout.html` and `docs.css` around them.
- `build/` holds the sample session for the replay page and the scripts that assemble the site.

On Vercel, `build/vercel-build.sh` builds LiveMap from source, embeds the sample session into the replay page, copies the pages and fonts, builds the docs with `build/docs.mjs`, takes the screenshots and writes everything to `public/`.

The sentence that says what LiveMap is stands word for word in the home page's headline, description and footer, in the docs' footer and first page, and in the picture for shared links, `src/og.jpg`. After a change, draw that picture again with `node build/og.mjs <picture of the app>`.

`livemap.in/demo` sends people to the web app's sample, `livemap.in/pricing` to the prices on the home page (`redirects` in `vercel.json`). `livemap.in/replay` plays a sample session in LiveMap for your computer. That session is scripted (`scripts/demo.mjs` in the LiveMap repository), so do not call it a real one.

To preview the docs, run `node build/docs.mjs public` and open `public/docs/index.html` through any static server. The script stops with an error on a broken docs link, an em dash, or a page missing from the sidebar.

`src/missing.html` is the offer page printed on posters and used in ads. `livemap.in/missing/<place>` shows the same page for any place name, so page views can be counted per poster, space or ad. Printed codes point there: do not remove the page or the rewrite in `vercel.json`.
