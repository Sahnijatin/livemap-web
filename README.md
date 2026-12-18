# livemap.in

The LiveMap website and live demo.

- `src/` holds the pages and the Vercel config. The docs at livemap.in/docs are in `src/docs/`: one file per page in `pages/`, with `layout.html` and `docs.css` around them.
- `build/` holds the demo data and the scripts that assemble the site.

On Vercel, `build/vercel-build.sh` builds LiveMap from source, embeds the demo session into its replay page, copies the pages and fonts, builds the docs with `build/docs.mjs`, takes the screenshots and writes everything to `public/`.

To preview the docs, run `node build/docs.mjs public` and open `public/docs/index.html` through any static server. The script stops with an error on a broken docs link, an em dash, or a page missing from the sidebar.
