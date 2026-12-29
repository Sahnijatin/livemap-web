# livemap.in

The LiveMap website.

- `src/` holds the pages and the Vercel config. The docs at livemap.in/docs are in `src/docs/`: one file per page in `pages/`, with `layout.html` and `docs.css` around them.
- `build/` holds the sample session for the replay page and the scripts that assemble the site.

On Vercel, `build/vercel-build.sh` builds LiveMap from source, embeds the sample session into the replay page, copies the pages and fonts, builds the docs with `build/docs.mjs`, takes the screenshots and writes everything to `public/`.

The sentence that says what LiveMap is stands word for word in the home page's headline, description and footer, in the docs' footer and first page, and in the picture for shared links, `src/og.jpg`. After a change, draw that picture again with `node build/og.mjs <picture of the app>`.

`livemap.in/demo` sends people to the web app's sample, `livemap.in/pricing` to the prices on the home page (`redirects` in `vercel.json`). `livemap.in/replay` plays a sample session in LiveMap for your computer. That session is scripted (`scripts/demo.mjs` in the LiveMap repository), so do not call it a real one.

The home page's pictures of the web app are photographs of the app itself, with sample data. To take them again, build the app (`web` in the LiveMap cloud repository), serve its `web/dist` on your computer with `view/index.html` answering every `/view/…` address, and run `node build/app-shots.mjs <that address>`. It also puts each picture's size in the page. The sample has no page for Proof, so for that picture the script opens the app's own Proof page and gives it a made-up result.

The docs' pictures come from the same script: `node build/app-shots.mjs <address> docs-` takes them all again, light and dark. Two of them leave out the app's line about which AI key Claim Check uses, because the pages say it in words.

To preview the docs, run `node build/docs.mjs public` and open `public/docs/index.html` through any static server. The script stops with an error on a broken docs link, an em dash, or a page missing from the sidebar.

`src/missing.html` is the offer page printed on posters and used in ads. `livemap.in/missing/<place>` shows the same page for any place name, so page views can be counted per poster, space or ad. Printed codes point there: do not remove the page or the rewrite in `vercel.json`.

The blog at livemap.in/blog is in `src/blog/`: one file per post in `posts/`, named after its address. `node build/blog.mjs public` builds it after the docs, and writes `sitemap.xml` and `llms.txt` for the whole site. A post starts with a comment holding its `title`, `description`, `date` (YYYY-MM-DD) the free `tool` it leads to, a short `answer`, the tool's `offer` and `button`, and, if you like, `updated`, `author`, `related` and `draft: true`. The top of `build/blog.mjs` says how a post is laid out. Drafts are left out, and so is a post whose tool has no page yet. While there are no posts the blog page shows the free tools instead, and is kept out of search engines and the sitemap. When you remove a post, add a redirect for its address to `vercel.json`.

`build/google-tag.mjs` puts `src/consent.js` in every built page. It loads the Google tag (Tag Manager container GTM-5LN5WVMG, which loads Google Analytics). In Europe and the UK it asks first, with the cookie banner. Tags are changed in Tag Manager, not here. When what it collects changes, update `src/docs/pages/privacy.html`.

`src/signed-up.html` counts sign-ups (the `sign_up` event). The web app (livemap-cloud, `web/src/signUp.ts`) opens it in a hidden frame once per new account, so Google's code never runs in the web app.

`livemap.in/hi` is the link in Jatin's personal messages. It shows the Breach Check page (rewrite in `vercel.json`) and keeps its own address, so its page views in Vercel Web Analytics are the taps. `src/consent.js` remembers the visit in the browser for 30 days, and `src/signed-up.html` then sends the event “Sign-up from /hi” once. Do not remove the rewrite: the link is in messages already sent.

Landing pages are in `src/landing/`, one file each, built by `build/landing.mjs` after the blog: `src/landing/breach-check.html` becomes livemap.in/breach-check. That page posts the typed address to `https://app.livemap.in/api/breach/site` (livemap-cloud, `src/hosted/siteReport.ts`), which answers livemap.in with the counts only. The report needs an account. When what it reads or keeps changes, update `src/docs/pages/privacy.html` and `src/legal/privacy.html`.

`src/landing/gitignore-generator.html` and `readme-generator.html` are free tools that run in the visitor's browser. The writing is in `gitignore.js` and `readme.js`, and `files.js` reads public repositories from GitHub, copies and downloads. After changing any of them, run `node --test build/landing.test.mjs`: it checks the ignore rules against git itself.

livemap.in/claude-skills lists skills from `src/landing/claude-skills.json`, with our own words for each. After a change to that list, run `node build/skills.mjs check`: it downloads every repository in the list, stops if a skill is gone, dates the check and writes the list into the page. `node build/skills.mjs` alone only writes the page. `skills-fit.js` works out which of them fit a repository, in the visitor's browser; the `uses` in the list say what each skill is for, and `node --test build/landing.test.mjs` checks both. Anyone can look around and pick. Using a skill needs a free account: the picks go to app.livemap.in/add-skill (livemap-cloud, `web/src/addSkill.tsx`) as `?from=` links, up to 12. There “Add to Claude” packs them into one file for Claude. A skill without a stated license, or with a description over 1,024 characters, can't go in: the check marks it `"file": false` and its card says so.

`src/landing/er-diagram-generator.html` draws a diagram from pasted SQL or a Prisma schema. `src/landing/er-diagram/` holds the reader (`schema.js`), the layout, the drawing and the page's own script. Anyone can look at the examples; opening their own diagram, or saving any, needs a free account (`account.js`). Run its tests with `node --test build/er-diagram.test.mjs`. Don't add anything that uploads or logs what people paste, because the page says it never leaves their browser.

`src/landing/account.js` is the free-account step the free tools share: anyone can fill a tool in, and the finished file needs a free account. It keeps the input in the browser, sends people to `https://app.livemap.in/free-tool` (livemap-cloud, `web/src/freeTool.tsx`, which lists the tools it may send people back to) and unlocks the tool when they return. Test it with `node --test build/account.test.mjs`.
