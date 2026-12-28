// livemap.in/claude-skills: works out what a public project is built with, and which skills in the list fit it. It runs in the visitor's browser.
(function (root) {
  // id, name, packages that show it (npm, PyPI, Go, Cargo, Composer, pub), files that show it. The ids are the "uses" in claude-skills.json.
  var TECH = [
    ['next', 'Next.js', /^next$/, /(^|\/)next\.config\.\w+$/], ['react', 'React', /^(react|next)$/], ['nuxt', 'Nuxt', /^nuxt$/], ['vue', 'Vue', /^(vue|nuxt)$/],
    ['svelte', 'Svelte', /^svelte$/], ['angular', 'Angular', /^@angular\/core$/], ['astro', 'Astro', /^astro$/], ['hono', 'Hono', /^hono$/], ['vite', 'Vite', /^vite$/],
    ['shadcn', 'shadcn/ui', null, /(^|\/)components\.json$/], ['gsap', 'GSAP', /^gsap$/], ['three', 'three.js', /^three$/], ['r3f', 'React Three Fiber', /^@react-three\/fiber$/], ['remotion', 'Remotion', /^remotion$/],
    ['supabase', 'Supabase', /^(@supabase\/.+|supabase|supabase_flutter)$/, /(^|\/)supabase\/config\.toml$/], ['firebase', 'Firebase', /^(firebase|firebase-admin|firebase_core|@react-native-firebase\/.+)$/, /(^|\/)(firebase\.json|firestore\.rules)$/],
    ['convex', 'Convex', /^convex$/], ['mongodb', 'MongoDB', /^(mongodb|mongoose|pymongo|motor|go\.mongodb\.org\/.+)$/], ['redis', 'Redis', /^(redis|ioredis|bullmq|celery|github\.com\/redis\/.+|predis\/predis)$/], ['upstash', 'Upstash', /^@upstash\/.+/],
    ['prisma', 'Prisma', /^(prisma|@prisma\/client)$/, /(^|\/)schema\.prisma$/], ['neon', 'Neon', /^@neondatabase\/.+/], ['postgres', 'Postgres', /^(pg|postgres|psycopg2?|psycopg2-binary|asyncpg|@supabase\/supabase-js|@neondatabase\/serverless|github\.com\/(lib\/pq|jackc\/pgx.*))$/],
    ['mysql', 'MySQL', /^(mysql2?|pymysql|mysqlclient|@planetscale\/database|github\.com\/go-sql-driver\/mysql)$/], ['clickhouse', 'ClickHouse', /^(@clickhouse\/.+|clickhouse-connect|clickhouse-driver|github\.com\/clickhouse\/.+)$/], ['sanity', 'Sanity', /^(sanity|next-sanity|@sanity\/.+)$/],
    ['clerk', 'Clerk', /^@clerk\/.+/], ['auth0', 'Auth0', /^(@auth0\/.+|auth0.*|express-openid-connect)$/], ['better-auth', 'Better Auth', /^better-auth$/], ['stripe', 'Stripe', /^(stripe|@stripe\/.+|stripe\/stripe-php|github\.com\/stripe\/.+)$/],
    ['resend', 'Resend', /^resend$/], ['react-email', 'React Email', /^(react-email|@react-email\/.+)$/], ['trigger', 'Trigger.dev', /^@trigger\.dev\/.+/], ['inngest', 'Inngest', /^inngest$/],
    ['ai-sdk', 'Vercel AI SDK', /^ai$/], ['claude-api', 'the Claude API', /^(@anthropic-ai\/sdk|anthropic)$/], ['gemini', 'Gemini', /^(@google\/genai|google-genai)$/], ['langchain', 'LangChain', /^(langchain|langgraph|@langchain\/.+)$/],
    ['elevenlabs', 'ElevenLabs', /^(elevenlabs|@elevenlabs\/.+)$/], ['mcp', 'MCP', /^(@modelcontextprotocol\/.+|mcp|fastmcp)$/], ['transformers-js', 'Transformers.js', /^@huggingface\/transformers$/], ['gradio', 'Gradio', /^gradio$/], ['cloudflare-agents', 'Cloudflare Agents', /^agents$/],
    ['expo', 'Expo', /^expo$/], ['react-native', 'React Native', /^react-native$/], ['flutter', 'Flutter', /^flutter$/], ['swift', 'Swift', null, /\.(swift|xcodeproj\/project\.pbxproj)$/], ['android', 'Android', null, /(^|\/)src\/main\/AndroidManifest\.xml$/],
    ['django', 'Django', /^django$/], ['python', 'Python', null, /(^|\/)(requirements[\w-]*\.txt|pyproject\.toml|Pipfile)$/], ['go', 'Go', null, /(^|\/)go\.mod$/], ['rust', 'Rust', null, /(^|\/)Cargo\.toml$/],
    ['laravel', 'Laravel', /^laravel\/framework$/], ['wordpress', 'WordPress', null, /(^|\/)(theme\.json|block\.json|wp-config-sample\.php)$/], ['shopify', 'Shopify', /^@shopify\/.+/, /(^|\/)shopify\.app(\.\w+)?\.toml$/],
    ['cloudflare', 'Cloudflare', /^wrangler$/, /(^|\/)wrangler\.(toml|jsonc?)$/], ['netlify', 'Netlify', /^@netlify\/.+/, /(^|\/)netlify\.toml$/], ['vercel', 'Vercel', /^@vercel\/.+/, /(^|\/)vercel\.json$/],
    ['terraform', 'Terraform', null, /\.tf$/], ['pulumi', 'Pulumi', /^@pulumi\/.+/, /(^|\/)Pulumi\.yaml$/], ['docker', 'Docker', null, /(^|\/)(Dockerfile|(docker-)?compose\.ya?ml)$/],
    ['playwright', 'Playwright', /^(@playwright\/test|playwright)$/], ['vitest', 'Vitest', /^vitest$/], ['pnpm', 'pnpm', null, /^pnpm-lock\.yaml$/], ['github-actions', 'GitHub Actions', null, /^\.github\/workflows\/.+\.ya?ml$/], ['claude-actions', 'Claude in GitHub Actions', null, /^\.github\/workflows\/claude[\w-]*\.ya?ml$/],
    ['frontend', 'a web page', /^(react|vue|svelte|astro|nuxt|next|@angular\/core|solid-js|preact)$/]
  ].map(function (t) { return { id: t[0], name: t[1], pkg: t[2], file: t[3] }; });

  // Example, test and downloaded folders say nothing about the project itself.
  var ASIDE = /(^|\/)(node_modules|vendor|examples?|samples?|fixtures?|templates?|tests?|__tests__|e2e|docs?|third_party|dist|build|\.git)\//i;
  var LISTS = /(^|\/)(package\.json|requirements[\w-]*\.txt|pyproject\.toml|go\.mod|composer\.json|pubspec\.yaml)$/;

  // The files worth reading: the ones that name packages, nearest the top first.
  function toRead(files) {
    return files.filter(function (f) { return LISTS.test(f) && !ASIDE.test(f); }).sort(function (a, b) { return a.split('/').length - b.split('/').length || (a < b ? -1 : 1); }).slice(0, 12);
  }
  function packages(path, text) {
    var name = path.split('/').pop(), out = [], j;
    if (/\.json$/.test(name)) {
      try { j = JSON.parse(text); } catch (e) { return out; }
      ['dependencies', 'devDependencies', 'peerDependencies', 'require', 'require-dev'].forEach(function (k) { if (j && j[k] && typeof j[k] === 'object') out = out.concat(Object.keys(j[k])); });
      return out;
    }
    text = text.replace(/(^|\s)(#|\/\/).*$/gm, '$1');
    if (name === 'go.mod') return (text.match(/^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/\S+)\s+v/gm) || []).map(function (l) { return l.replace(/^\s*(require\s+)?/, '').split(/\s/)[0].toLowerCase().replace(/\/v\d+$/, ''); });
    if (name === 'pubspec.yaml') return (text.match(/^ {2}[\w]+:/gm) || []).map(function (l) { return l.trim().slice(0, -1); });
    if (name === 'pyproject.toml') {
      text = text.replace(/^(name|description|version)\s*=.*$/gm, '');
      return (text.match(/["'][A-Za-z][\w.-]*|^[A-Za-z][\w.-]*(?=\s*=\s*["'{])/gm) || []).map(function (l) { return l.replace(/["']/, '').toLowerCase(); });
    }
    return (text.match(/^[A-Za-z0-9][\w.-]*/gm) || []).map(function (l) { return l.toLowerCase(); });
  }
  // What the project uses. files: every path in it. texts: { path: text } for the ones from toRead.
  function uses(files, texts) {
    var pkgs = [], own = files.filter(function (f) { return !ASIDE.test(f); });
    Object.keys(texts).forEach(function (p) { if (texts[p]) pkgs = pkgs.concat(packages(p, texts[p])); });
    var ids = TECH.filter(function (t) { return (t.pkg && pkgs.some(function (p) { return t.pkg.test(p); })) || (t.file && own.some(function (f) { return t.file.test(f); })); }).map(function (t) { return t.id; });
    // A phone app is not a web page, though React Native uses React and Flutter keeps Swift and Android files.
    var phone = ids.indexOf('react-native') > -1, web = ids.indexOf('next') > -1 || ids.indexOf('vite') > -1 || ids.indexOf('astro') > -1;
    if (phone && !web) ids = without(ids, ['react', 'frontend']);
    if (phone || ids.indexOf('flutter') > -1) ids = without(ids, ['swift', 'android']);
    if (ids.indexOf('expo') > -1) ids = without(ids, ['vite']);
    return ids;
  }
  function without(list, out) { return list.filter(function (x) { return out.indexOf(x) < 0; }); }
  // Skills already in the project, by folder name.
  function has(files) {
    return files.map(function (f) { return /^\.(?:claude|agents)\/skills\/([^/]+)\/SKILL\.md$/i.exec(f); }).filter(Boolean).map(function (m) { return m[1]; });
  }
  // The skills that fit, a few for each thing the project uses, at most `most`. skills: [{ id, uses }], where "a+b" needs both.
  function fit(skills, ids, most) {
    var order = ids.filter(function (i) { return i !== 'frontend'; }).concat(ids.indexOf('frontend') > -1 ? ['frontend'] : []), out = [], round = 0, more = true;
    var by = order.map(function (id) { return skills.filter(function (s) { var u = (s.uses || '').split('+'); return u[0] === id && u.every(function (x) { return ids.indexOf(x) > -1; }); }); });
    while (more && out.length < most) {
      more = false;
      by.forEach(function (list) { if (list[round]) { more = true; if (out.length < most) out.push(list[round]); } });
      round++;
    }
    return out;
  }
  // "github.com/you/app", a full address or "you/app".
  function repo(text) {
    var m = /^\s*(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)?([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#].*)?\s*$/i.exec(text);
    return m && !/\.(com|in|io|dev|app|org|net)$/i.test(m[1]) ? { owner: m[1], name: m[2] } : null;
  }

  var api = { TECH: TECH, toRead: toRead, packages: packages, uses: uses, has: has, fit: fit, repo: repo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SkillsFit = api;
})(this);
