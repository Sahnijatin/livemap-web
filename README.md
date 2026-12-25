# livemap.in

The LiveMap website and live demo.

- `src/` holds the pages and the Vercel config. The docs at livemap.in/docs are in `src/docs/`: one file per page in `pages/`, with `layout.html` and `docs.css` around them.
- `build/` holds the demo data and the scripts that assemble the site.

On Vercel, `build/vercel-build.sh` builds LiveMap from source, embeds the demo session into its replay page, copies the pages and fonts, builds the docs with `build/docs.mjs`, takes the screenshots and writes everything to `public/`.

To preview the docs, run `node build/docs.mjs public` and open `public/docs/index.html` through any static server. The script stops with an error on a broken docs link, an em dash, or a page missing from the sidebar.

`src/missing.html` is the offer page printed on posters and used in ads. `livemap.in/missing/<place>` shows the same page for any place name, so page views can be counted per poster, space or ad. Printed codes point there: do not remove the page or the rewrite in `vercel.json`.

The blog at livemap.in/blog is in `src/blog/`: one file per post in `posts/`, named after its address. `node build/blog.mjs public` builds it after the docs, and writes `sitemap.xml` and `llms.txt` for the whole site. A post starts with a comment holding its `title`, `description`, `date` (YYYY-MM-DD) and, if you like, `updated`, `author` and `draft: true`. Drafts are left out. While there are no posts the blog page is kept out of search engines and the sitemap.

`build/google-tag.mjs` puts `src/consent.js` in every built page. It loads the Google tag (Tag Manager container GTM-5LN5WVMG, which loads Google Analytics). In Europe and the UK it asks first, with the cookie banner. Tags are changed in Tag Manager, not here. When what it collects changes, update `src/docs/pages/privacy.html`.

`src/signed-up.html` counts sign-ups (the `sign_up` event). The web app (livemap-cloud, `web/src/signUp.ts`) opens it in a hidden frame once per new account, so Google's code never runs in the web app.
